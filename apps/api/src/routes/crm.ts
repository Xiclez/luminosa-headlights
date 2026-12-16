import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { db, type BookingStatus, type Prisma } from "../lib/db.ts";
import { audit, can, HttpError, tenantOf } from "../lib/auth.ts";
import { campaignQueue, notifyQueue, publish } from "../lib/redis.ts";
import { toE164 } from "../lib/util.ts";
import { createBooking, queueTemplate, rescheduleBooking } from "../services/bookings.ts";
import { CHANNELS, ensureConversation, sendTemplate, sendToCustomer, TEMPLATE_KEYS, type TemplateKey } from "../services/messaging.ts";
import { refundDeposit } from "../services/stripe.ts";
import * as paypal from "../services/paypal.ts";
import { audienceWhere } from "../jobs/campaigns.ts";

const STATUSES = ["PENDING_PAYMENT", "CONFIRMED", "ON_THE_WAY", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"] as const;
const ORDER: Record<string, number> = { PENDING_PAYMENT: 0, CONFIRMED: 1, ON_THE_WAY: 2, IN_PROGRESS: 3, COMPLETED: 4 };
// customer-facing messages wait a moment so a mistaken tap can be undone before anything is sent
const UNDO_MS = 15_000;
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const TIME = z.string().regex(/^\d{2}:\d{2}$/);

const dropJobs = (bookingId: string, keys: TemplateKey[]) =>
  Promise.all(keys.map(async (k) => (await notifyQueue.getJob(`${k}-${bookingId}`))?.remove().catch(() => {})));

/** Bookings the current user may touch: technicians only their own. */
function bookingScope(req: FastifyRequest, id: string): Prisma.BookingWhereInput {
  return { id, tenantId: tenantOf(req), ...(req.auth!.role === "TECHNICIAN" ? { assigneeId: req.auth!.sub } : {}) };
}
async function findBooking(req: FastifyRequest) {
  const b = await db.booking.findFirst({ where: bookingScope(req, (req.params as { id: string }).id) });
  if (!b) throw new HttpError(404, "Not found");
  return b;
}

/** Job finished: invoice (after any on-site payment), review request, one-year follow-up. */
async function completeJob(bookingId: string) {
  await queueTemplate(bookingId, "completed_invoice", UNDO_MS);
  await queueTemplate(bookingId, "review_request", 2 * 3600_000);
  await queueTemplate(bookingId, "recall_12m", 365 * 86400_000);
  const b = await db.booking.findUnique({ where: { id: bookingId }, select: { customerId: true } });
  if (b) await db.customer.update({ where: { id: b.customerId }, data: { tags: { push: "review_pending" } } }).catch(() => {});
}

export default async function crmRoutes(app: FastifyInstance) {
  // ---------------- agenda / bookings ----------------

  app.get("/bookings", { preHandler: can("bookings.read") }, async (req) => {
    const q = z.object({ from: z.coerce.date(), to: z.coerce.date(), status: z.string().optional(), mine: z.coerce.boolean().optional() }).parse(req.query);
    const tid = tenantOf(req);
    const where: Prisma.BookingWhereInput = {
      tenantId: tid, startsAt: { gte: q.from, lt: q.to },
      ...(q.status
        ? { status: { in: q.status.split(",") as BookingStatus[] } }
        // hide abandoned/replaced holds, but keep anything that has money on it
        // (a hold the visitor replaced is CANCELLED but keeps its expiry; real cancellations clear it)
        : { NOT: [{ status: "PENDING_PAYMENT", holdExpiresAt: { lt: new Date() } }, { status: "CANCELLED", holdExpiresAt: { not: null } }] }),
      ...(q.mine || req.auth!.role === "TECHNICIAN" ? { assigneeId: req.auth!.sub } : {}),
    };
    return db.booking.findMany({
      where, orderBy: { startsAt: "asc" },
      include: { customer: { select: { id: true, name: true, phone: true } }, service: { select: { key: true, nameEn: true, nameEs: true } }, assignee: { select: { id: true, name: true } } },
    });
  });

  app.get("/bookings/:id", { preHandler: can("bookings.read") }, async (req) => {
    const b = await db.booking.findFirst({
      where: bookingScope(req, (req.params as { id: string }).id),
      include: { customer: true, service: true, assignee: { select: { id: true, name: true } }, payments: { orderBy: { createdAt: "desc" } } },
    });
    if (!b) throw new HttpError(404, "Not found");
    return b;
  });

  /** Staff booking (phone call, walk-in, WhatsApp lead): send a deposit link, or confirm without deposit. */
  app.post("/bookings", { preHandler: can("bookings.write") }, async (req) => {
    const b = z.object({
      customerId: z.string().optional(),
      name: z.string().trim().min(1).max(120).optional(), phone: z.string().optional(),
      service: z.string(), addons: z.array(z.string()).default([]), date: DATE, time: TIME,
      address: z.string().trim().min(3).max(200), city: z.string().max(80).optional(), notes: z.string().max(1000).optional(),
      vehicle: z.string().max(120).optional(), assigneeId: z.string().nullable().optional(),
      mode: z.enum(["link", "confirm"]),
    }).parse(req.body);
    if (req.auth!.role === "TECHNICIAN") throw new HttpError(403, "Los técnicos no crean citas");
    const tid = tenantOf(req);
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tid } });
    const existing = b.customerId ? await db.customer.findFirst({ where: { id: b.customerId, tenantId: tid } }) : null;
    const name = existing?.name ?? b.name, phone = existing?.phone ?? b.phone;
    if (!name || !phone) throw new HttpError(400, "Falta nombre o teléfono del cliente");
    const booking = await createBooking(t, {
      service: b.service, addons: b.addons, date: b.date, time: b.time, name, phone, email: existing?.email ?? undefined,
      address: b.address, city: b.city, notes: b.notes, vehicle: b.vehicle, lang: (existing?.lang as "en" | "es") ?? "en",
    }, { confirmed: b.mode === "confirm", holdMinutes: 24 * 60, staff: true });
    if (b.assigneeId) await db.booking.update({ where: { id: booking.id }, data: { assigneeId: b.assigneeId } });
    await ensureConversation(tid, booking.customerId);
    if (b.mode === "link") await queueTemplate(booking.id, "booking_payment_link");
    await audit(req, "booking.create", booking.id, { mode: b.mode });
    await publish(tid, "booking", { id: booking.id, status: booking.status });
    return booking;
  });

  app.post("/bookings/:id/reschedule", { preHandler: can("bookings.write") }, async (req) => {
    const { date, time, notify } = z.object({ date: DATE, time: TIME, notify: z.boolean().default(true) }).parse(req.body);
    const b = await findBooking(req);
    if (["COMPLETED", "CANCELLED", "NO_SHOW"].includes(b.status)) throw new HttpError(409, "Esta cita ya está cerrada");
    const t = await db.tenant.findUniqueOrThrow({ where: { id: b.tenantId } });
    const updated = await rescheduleBooking(t, b, date, time, notify);
    await audit(req, "booking.reschedule", b.id, { from: b.startsAt, date, time });
    return updated;
  });

  app.patch("/bookings/:id", { preHandler: can("bookings.write") }, async (req) => {
    const body = z.object({
      status: z.enum(STATUSES).optional(),
      assigneeId: z.string().nullable().optional(),
      notes: z.string().max(2000).optional(),
      notify: z.boolean().default(true),
    }).parse(req.body);
    const b = await findBooking(req);
    if (body.assigneeId !== undefined && req.auth!.role === "TECHNICIAN") throw new HttpError(403, "Solo un gerente puede reasignar citas");
    const updated = await db.booking.update({
      where: { id: b.id },
      data: { status: body.status, notes: body.notes, assigneeId: body.assigneeId, ...(body.status === "CONFIRMED" || body.status === "CANCELLED" ? { holdExpiresAt: null } : {}) },
    });
    if (body.status && body.status !== b.status) {
      const back = (ORDER[body.status] ?? 9) < (ORDER[b.status] ?? 9);
      if (back) {
        // undo: anything not yet sent for the later state is dropped
        await dropJobs(b.id, ["on_the_way", "completed_invoice", "review_request", "recall_12m"]);
      } else if (body.notify) {
        if (body.status === "CONFIRMED" && b.status === "PENDING_PAYMENT") await queueTemplate(b.id, "booking_confirmed");
        if (body.status === "ON_THE_WAY") await queueTemplate(b.id, "on_the_way", UNDO_MS);
        if (body.status === "COMPLETED") await completeJob(b.id);
        if (body.status === "CANCELLED") {
          await queueTemplate(b.id, "booking_cancelled", UNDO_MS);
          await dropJobs(b.id, ["reminder_24h", "on_the_way"]);
        }
      }
    }
    await audit(req, "booking.update", b.id, body);
    await publish(b.tenantId, "booking", { id: b.id, status: updated.status });
    return updated;
  });

  /** Balance paid on site (cash / Zelle / card reader). `complete` also closes the job and sends the invoice. */
  app.post("/bookings/:id/payments", { preHandler: can("bookings.write") }, async (req) => {
    const { amountCents, method, complete } = z.object({
      amountCents: z.number().int().positive(), method: z.enum(["cash", "zelle", "card_reader", "other"]), complete: z.boolean().default(false),
    }).parse(req.body);
    const b = await findBooking(req);
    const balance = b.totalCents - b.paidCents;
    if (amountCents > balance) throw new HttpError(400, `El saldo pendiente es $${(balance / 100).toFixed(2)}`);
    const p = await db.payment.create({
      data: {
        tenantId: b.tenantId, bookingId: b.id, provider: "CASH", providerRef: `manual-${b.id}-${Date.now()}`, method, status: "SUCCEEDED",
        amountCents, netCents: amountCents, paidAt: new Date(),
      },
    });
    await db.booking.update({ where: { id: b.id }, data: { paidCents: { increment: amountCents }, ...(complete ? { status: "COMPLETED" } : {}) } });
    if (complete && b.status !== "COMPLETED") await completeJob(b.id);
    await audit(req, "payment.manual", b.id, { amountCents, method, complete });
    await publish(b.tenantId, "booking", { id: b.id, status: complete ? "COMPLETED" : b.status });
    return p;
  });

  /** Undo a mistaken on-site payment (same day only). */
  app.delete("/bookings/:id/payments/:pid", { preHandler: can("bookings.write") }, async (req) => {
    const b = await findBooking(req);
    const p = await db.payment.findFirst({ where: { id: (req.params as { pid: string }).pid, bookingId: b.id, provider: "CASH" } });
    if (!p) throw new HttpError(404, "Not found");
    if (Date.now() - p.createdAt.getTime() > 24 * 3600_000) throw new HttpError(409, "Solo se pueden borrar cobros del mismo día");
    await db.payment.delete({ where: { id: p.id } });
    await db.booking.update({ where: { id: b.id }, data: { paidCents: { decrement: p.amountCents } } });
    await audit(req, "payment.manual_deleted", b.id, { amountCents: p.amountCents, method: p.method });
    return { ok: true };
  });

  /** Refund the online deposit(s) of a booking through Stripe / PayPal. */
  app.post("/bookings/:id/refund", { preHandler: can("bookings.write") }, async (req) => {
    if (req.auth!.role === "TECHNICIAN") throw new HttpError(403, "Solo un gerente puede reembolsar");
    const b = await findBooking(req);
    const t = await db.tenant.findUniqueOrThrow({ where: { id: b.tenantId } });
    const pays = await db.payment.findMany({ where: { bookingId: b.id, status: "SUCCEEDED", provider: { in: ["STRIPE", "PAYPAL"] } } });
    if (!pays.length) throw new HttpError(400, "Esta cita no tiene pagos en línea para reembolsar");
    let refunded = 0;
    for (const p of pays) {
      if (p.provider === "STRIPE") {
        if (!t.stripeAccountId) throw new HttpError(400, "Stripe no está conectado");
        await refundDeposit(t.stripeAccountId, p.providerRef); // webhook updates amounts
        refunded += p.amountCents;
      } else {
        const captureId = (p.raw as { captureId?: string } | null)?.captureId;
        if (!captureId) throw new HttpError(400, "Falta el ID de captura de PayPal");
        const amt = await paypal.refundCapture(t, captureId);
        await db.payment.update({ where: { id: p.id }, data: { status: "REFUNDED", refundedCents: amt, netCents: p.netCents - amt } });
        await db.booking.update({ where: { id: b.id }, data: { paidCents: { decrement: amt } } });
        refunded += amt;
      }
    }
    await db.booking.update({ where: { id: b.id }, data: { alert: null } });
    await audit(req, "booking.refund", b.id, { refunded });
    await publish(b.tenantId, "payment", { refunded: true });
    return { refunded };
  });

  app.post("/bookings/:id/send", { preHandler: can("chat.send") }, async (req) => {
    const { template } = z.object({ template: z.enum(TEMPLATE_KEYS) }).parse(req.body);
    const b = await findBooking(req);
    return sendTemplate(b.id, template, req.auth!.sub);
  });

  // ---------------- customers ----------------

  app.get("/customers", { preHandler: can("customers.read") }, async (req) => {
    const q = z.object({ search: z.string().optional(), tag: z.string().optional(), take: z.coerce.number().max(200).default(50), skip: z.coerce.number().default(0) }).parse(req.query);
    const where: Prisma.CustomerWhereInput = {
      tenantId: tenantOf(req),
      ...(q.tag ? { tags: { has: q.tag } } : {}),
      ...(q.search ? { OR: [{ name: { contains: q.search, mode: "insensitive" } }, { phone: { contains: q.search } }, { email: { contains: q.search, mode: "insensitive" } }] } : {}),
    };
    const [items, total] = await Promise.all([
      db.customer.findMany({
        where, take: q.take, skip: q.skip, orderBy: { createdAt: "desc" },
        include: { _count: { select: { bookings: true } }, bookings: { select: { startsAt: true, paidCents: true }, orderBy: { startsAt: "desc" }, take: 1 } },
      }),
      db.customer.count({ where }),
    ]);
    return { items, total };
  });

  /** Tags in use (campaign audience chips, customer form suggestions). */
  app.get("/customers/tags", { preHandler: can("customers.read") }, async (req) => {
    const rows = await db.$queryRaw<{ tag: string; n: bigint }[]>`
      SELECT unnest(tags) AS tag, COUNT(*) AS n FROM "Customer" WHERE "tenantId" = ${tenantOf(req)} GROUP BY 1 ORDER BY 2 DESC LIMIT 30`;
    return rows.filter((r) => !["demo", "review_pending"].includes(r.tag)).map((r) => ({ tag: r.tag, count: Number(r.n) }));
  });

  app.get("/customers/:id", { preHandler: can("customers.read") }, async (req) => {
    const c = await db.customer.findFirst({
      where: { id: (req.params as { id: string }).id, tenantId: tenantOf(req) },
      include: {
        bookings: { orderBy: { startsAt: "desc" }, take: 50, include: { service: { select: { nameEs: true } } } },
        conversations: { select: { id: true } },
      },
    });
    if (!c) throw new HttpError(404, "Not found");
    const spent = c.bookings.reduce((s, b) => s + b.paidCents, 0);
    return { ...c, conversationId: c.conversations[0]?.id ?? null, spentCents: spent };
  });

  app.post("/customers", { preHandler: can("customers.write") }, async (req) => {
    const b = z.object({
      name: z.string().min(1), phone: z.string(), email: z.string().email().optional(), tags: z.array(z.string()).default([]),
      lang: z.enum(["en", "es"]).default("en"), marketingOptIn: z.boolean().default(false), channel: z.enum(CHANNELS).default("sms"),
    }).parse(req.body);
    const phone = toE164(b.phone);
    if (!phone) throw new HttpError(400, "Invalid phone");
    return db.customer.create({ data: { ...b, phone, tenantId: tenantOf(req), optInAt: b.marketingOptIn ? new Date() : null } });
  });

  app.patch("/customers/:id", { preHandler: can("customers.write") }, async (req) => {
    const b = z.object({ name: z.string().optional(), email: z.string().email().nullable().optional(), tags: z.array(z.string()).optional(), notes: z.string().nullable().optional(), marketingOptIn: z.boolean().optional(), lang: z.enum(["en", "es"]).optional(), channel: z.enum(CHANNELS).optional() }).parse(req.body);
    const r = await db.customer.updateMany({
      where: { id: (req.params as { id: string }).id, tenantId: tenantOf(req) },
      data: { ...b, ...(b.marketingOptIn ? { optInAt: new Date() } : {}) },
    });
    if (!r.count) throw new HttpError(404, "Not found");
    return { ok: true };
  });

  /** Open (or start) the WhatsApp conversation with a customer. */
  app.post("/customers/:id/conversation", { preHandler: can("chat.read") }, async (req) => {
    const c = await db.customer.findFirst({ where: { id: (req.params as { id: string }).id, tenantId: tenantOf(req) } });
    if (!c) throw new HttpError(404, "Not found");
    const conv = await ensureConversation(c.tenantId, c.id);
    return { id: conv.id };
  });

  // ---------------- inbox / chat ----------------

  app.get("/conversations", { preHandler: can("chat.read") }, async (req) => {
    const q = z.object({ status: z.enum(["OPEN", "PENDING", "CLOSED"]).optional(), search: z.string().optional() }).parse(req.query);
    return db.conversation.findMany({
      where: {
        tenantId: tenantOf(req), ...(q.status ? { status: q.status } : {}),
        ...(q.search ? { customer: { OR: [{ name: { contains: q.search, mode: "insensitive" } }, { phone: { contains: q.search } }] } } : {}),
      },
      orderBy: { lastMessageAt: "desc" }, take: 100,
      include: {
        customer: { select: { id: true, name: true, phone: true, tags: true } },
        assignee: { select: { id: true, name: true } },
      },
    });
  });

  app.get("/conversations/:id", { preHandler: can("chat.read") }, async (req) => {
    const c = await db.conversation.findFirst({
      where: { id: (req.params as { id: string }).id, tenantId: tenantOf(req) },
      include: {
        customer: { include: { bookings: { orderBy: { startsAt: "desc" }, take: 5, include: { service: true } } } },
        messages: { orderBy: { createdAt: "desc" }, take: 200, include: { user: { select: { name: true } } } },
      },
    });
    if (!c) throw new HttpError(404, "Not found");
    if (c.unread) await db.conversation.update({ where: { id: c.id }, data: { unread: 0 } });
    return { ...c, messages: c.messages.reverse() };
  });

  app.post("/conversations/:id/messages", { preHandler: can("chat.send") }, async (req) => {
    const { body } = z.object({ body: z.string().trim().min(1).max(4000) }).parse(req.body);
    const c = await db.conversation.findFirst({ where: { id: (req.params as { id: string }).id, tenantId: tenantOf(req) } });
    if (!c) throw new HttpError(404, "Not found");
    return sendToCustomer({ tenantId: c.tenantId, customerId: c.customerId, body, source: "manual", userId: req.auth!.sub });
  });

  /** Resend a message that failed (e.g. WhatsApp was disconnected). */
  app.post("/messages/:id/retry", { preHandler: can("chat.send") }, async (req) => {
    const m = await db.message.findFirst({ where: { id: (req.params as { id: string }).id, status: "failed", conversation: { tenantId: tenantOf(req) } }, include: { conversation: true } });
    if (!m) throw new HttpError(404, "Not found");
    const sent = await sendToCustomer({ tenantId: m.conversation.tenantId, customerId: m.conversation.customerId, body: m.body, source: "manual", userId: req.auth!.sub });
    await db.message.delete({ where: { id: m.id } });
    return sent;
  });

  app.patch("/conversations/:id", { preHandler: can("chat.send") }, async (req) => {
    const b = z.object({ status: z.enum(["OPEN", "PENDING", "CLOSED"]).optional(), assigneeId: z.string().nullable().optional() }).parse(req.body);
    const r = await db.conversation.updateMany({ where: { id: (req.params as { id: string }).id, tenantId: tenantOf(req) }, data: b });
    if (!r.count) throw new HttpError(404, "Not found");
    return { ok: true };
  });

  // ---------------- campaigns (promotions / announcements) ----------------

  const CampaignBody = z.object({
    name: z.string().max(120).optional(),
    body: z.string().min(1).max(4000),
    bodyEn: z.string().max(4000).optional().nullable(),
    audience: z.object({
      tags: z.array(z.string()).optional(),
      lang: z.enum(["en", "es"]).optional(),
      lastBookingBeforeDays: z.number().int().positive().optional(),
      hasBooked: z.boolean().optional(),
    }).default({}),
    scheduledAt: z.coerce.date().nullable().optional(),
  });

  app.get("/campaigns", { preHandler: can("campaigns.manage") }, async (req) =>
    db.campaign.findMany({ where: { tenantId: tenantOf(req) }, orderBy: { createdAt: "desc" } }));

  app.post("/campaigns/preview", { preHandler: can("campaigns.manage") }, async (req) => {
    const { audience } = CampaignBody.pick({ audience: true }).parse(req.body);
    const where = audienceWhere(tenantOf(req), audience);
    const [count, sample, en] = await Promise.all([
      db.customer.count({ where }),
      db.customer.findMany({ where, take: 5, select: { name: true, phone: true } }),
      db.customer.count({ where: { AND: [where, { lang: "en" }] } }),
    ]);
    return { count, sample, en };
  });

  app.post("/campaigns", { preHandler: can("campaigns.manage") }, async (req) => {
    const b = CampaignBody.parse(req.body);
    // name defaults to the first line of the message + date, so nobody has to invent one
    const name = b.name?.trim() || `${b.body.split("\n")[0].replace(/\{\{\w+\}\}/g, "").slice(0, 50).trim()} · ${new Date().toLocaleDateString("es-MX", { day: "numeric", month: "short" })}`;
    return db.campaign.create({ data: { ...b, name, tenantId: tenantOf(req), createdById: req.auth!.sub } });
  });

  app.post("/campaigns/:id/send", { preHandler: can("campaigns.manage") }, async (req) => {
    const tid = tenantOf(req);
    const c = await db.campaign.findFirst({ where: { id: (req.params as { id: string }).id, tenantId: tid } });
    if (!c) throw new HttpError(404, "Not found");
    if (!["DRAFT", "SCHEDULED"].includes(c.status)) throw new HttpError(409, "Campaign already sent");
    const delay = c.scheduledAt ? c.scheduledAt.getTime() - Date.now() : 0;
    await db.campaign.update({ where: { id: c.id }, data: { status: delay > 0 ? "SCHEDULED" : "SENDING" } });
    await campaignQueue.add("run", { campaignId: c.id }, { jobId: `campaign-${c.id}`, delay: Math.max(0, delay) });
    await audit(req, "campaign.send", c.id);
    return { ok: true };
  });

  app.post("/campaigns/:id/cancel", { preHandler: can("campaigns.manage") }, async (req) => {
    const id = (req.params as { id: string }).id;
    const r = await db.campaign.updateMany({ where: { id, tenantId: tenantOf(req), status: { in: ["SCHEDULED", "SENDING", "DRAFT"] } }, data: { status: "CANCELLED" } });
    await (await campaignQueue.getJob(`campaign-${id}`))?.remove().catch(() => {});
    return { ok: r.count > 0 };
  });
}
