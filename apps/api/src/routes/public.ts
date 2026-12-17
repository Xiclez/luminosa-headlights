import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { db } from "../lib/db.ts";
import { HttpError } from "../lib/auth.ts";
import { formatInZone } from "../lib/util.ts";
import { verifyRebook } from "../lib/jwt.ts";
import { env } from "../config.ts";
import { availability, closedDates, createBooking, settingsOf } from "../services/bookings.ts";
import { createDepositIntent } from "../services/stripe.ts";
import * as paypal from "../services/paypal.ts";
import { recordSuccess } from "../services/payments.ts";
import { ensureConversation } from "../services/messaging.ts";
import { publicUrl } from "../services/media.ts";

/** Public requests resolve their tenant from the Host header (custom domains), falling back to the default. */
async function tenantFor(req: FastifyRequest) {
  const host = (req.headers["x-forwarded-host"] as string | undefined ?? req.headers.host ?? "").split(":")[0].toLowerCase();
  const t = (host && (await db.tenant.findFirst({ where: { domains: { has: host } } })))
    || (await db.tenant.findUnique({ where: { slug: (req.headers["x-tenant"] as string) || env.DEFAULT_TENANT_SLUG } }));
  if (!t) throw new HttpError(404, "Business not found");
  return t;
}

export default async function publicRoutes(app: FastifyInstance) {
  /** Caddy on-demand TLS asks here before issuing a certificate for an unknown hostname. */
  app.get("/domain-check", async (req, rep) => {
    const { domain } = z.object({ domain: z.string().toLowerCase() }).parse(req.query);
    const t = await db.tenant.findFirst({ where: { domains: { has: domain } }, select: { id: true } });
    return rep.code(t ? 200 : 404).send({ ok: !!t });
  });

  app.get("/config", async (req) => {
    const t = await tenantFor(req);
    const s = settingsOf(t);
    const services = await db.service.findMany({ where: { tenantId: t.id, active: true }, orderBy: { sort: "asc" } });
    return {
      business: { name: t.name, phone: t.phone, timezone: t.timezone },
      depositCents: s.depositCents,
      bookingWindowDays: s.bookingWindowDays,
      closedWeekdays: s.closedWeekdays,
      closedDates: await closedDates(t), // weekly days off + full-day time off inside the window
      cities: s.cities,
      services: services.map((x) => ({ key: x.key, nameEn: x.nameEn, nameEs: x.nameEs, priceCents: x.priceCents, durationMin: x.durationMin, isAddon: x.isAddon })),
      payments: {
        stripe: t.stripeAccountId && t.stripeStatus === "active" ? { publishableKey: env.STRIPE_PUBLISHABLE_KEY, accountId: t.stripeAccountId } : null,
        paypal: t.paypalClientId ? { clientId: t.paypalClientId } : null,
      },
    };
  });

  /** Before/after photos and work videos the business uploaded from the panel. */
  app.get("/media", async (req) => {
    const t = await tenantFor(req);
    const items = await db.mediaItem.findMany({ where: { tenantId: t.id, active: true, status: "ready" }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
    const out = (k: string) => items.filter((x) => x.kind === k).map((x) => ({
      id: x.id, url: publicUrl(x.file), poster: publicUrl(x.poster), width: x.width, height: x.height, captionEn: x.captionEn, captionEs: x.captionEs, place: x.place,
    }));
    return { photos: out("photo"), videos: out("video") };
  });

  app.get("/availability", async (req) => {
    const { date } = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(req.query);
    return { date, slots: await availability(await tenantFor(req), date) };
  });

  const BookingBody = z.object({
    service: z.string(),
    addons: z.array(z.string()).default([]),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z.string().regex(/^\d{2}:\d{2}$/),
    name: z.string().trim().min(2).max(120),
    phone: z.string().min(7).max(30),
    email: z.string().email().optional().or(z.literal("")),
    address: z.string().trim().min(3).max(200),
    city: z.string().max(80).optional(),
    notes: z.string().max(1000).optional(),
    vehicle: z.string().max(120).optional(),
    lang: z.enum(["en", "es"]).default("en"),
    marketingOptIn: z.boolean().default(false),
    acceptTerms: z.literal(true, { message: "Please accept the Privacy Policy & Terms to book." }), // checkbox on the site; stored as proof
    channel: z.enum(["sms", "email"]).default("sms"), // how the customer wants confirmations and reminders
    replaceHold: z.string().max(40).optional(), // the visitor's own previous unpaid hold
  }).refine((b) => b.channel !== "email" || !!b.email, { message: "Email is required to get confirmations by email", path: ["email"] });

  app.post("/bookings", { config: { rateLimit: { max: 8, timeWindow: "10 minutes" } } }, async (req) => {
    const t = await tenantFor(req);
    const { replaceHold, ...body } = BookingBody.parse(req.body);
    const booking = await createBooking(t, body, { replaceHold });
    await ensureConversation(t.id, booking.customerId);
    return { id: booking.id, code: booking.code, totalCents: booking.totalCents, depositCents: booking.depositCents, startsAt: booking.startsAt };
  });

  /** What the pay link / confirmation screen needs to show (no personal data beyond what the visitor typed). */
  app.get("/bookings/:id/summary", async (req) => {
    const t = await tenantFor(req);
    const b = await db.booking.findFirst({ where: { id: (req.params as { id: string }).id, tenantId: t.id }, include: { service: true, customer: true } });
    if (!b) throw new HttpError(404, "Booking not found");
    const lang = b.customer.lang;
    return {
      id: b.id, code: b.code, status: b.status, paid: b.paidCents >= b.depositCents,
      expired: b.status === "PENDING_PAYMENT" && !!b.holdExpiresAt && b.holdExpiresAt < new Date(),
      service: b.service.key, addons: (b.addons as { key: string }[]).map((x) => x.key),
      totalCents: b.totalCents, depositCents: b.depositCents, startsAt: b.startsAt,
      date: new Intl.DateTimeFormat("en-CA", { timeZone: t.timezone }).format(b.startsAt), // YYYY-MM-DD
      time: formatInZone(b.startsAt, t.timezone, "en", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
      address: b.address, city: b.city, firstName: b.customer.name.split(" ")[0], lang,
    };
  });

  /** Yearly reminder link: pre-fills the booking form for a returning customer. */
  app.get("/rebook", async (req) => {
    const t = await tenantFor(req);
    const { token } = z.object({ token: z.string().max(600) }).parse(req.query); // JWTs are too long for a path param
    let cid: string;
    try { const r = await verifyRebook(token); if (r.tenantId !== t.id) throw 0; cid = r.customerId; }
    catch { throw new HttpError(410, "This link expired"); }
    const c = await db.customer.findUniqueOrThrow({ where: { id: cid }, include: { bookings: { orderBy: { startsAt: "desc" }, take: 1, include: { service: true } } } });
    const last = c.bookings[0];
    return {
      name: c.name, phone: c.phone, email: c.email, lang: c.lang,
      address: last?.address, city: last?.city, vehicle: last?.vehicle, service: last?.service.key,
    };
  });

  async function payableBooking(req: FastifyRequest, id: string) {
    const t = await tenantFor(req);
    const b = await db.booking.findFirst({ where: { id, tenantId: t.id }, include: { customer: true, service: true } });
    if (!b) throw new HttpError(404, "Booking not found");
    if (b.status !== "PENDING_PAYMENT") throw new HttpError(409, "This booking is already paid");
    if (b.holdExpiresAt && b.holdExpiresAt < new Date()) throw new HttpError(410, "This hold expired — please book again.");
    return { t, b };
  }

  app.post("/bookings/:id/stripe", async (req) => {
    const { t, b } = await payableBooking(req, (req.params as { id: string }).id);
    if (!t.stripeAccountId || t.stripeStatus !== "active") throw new HttpError(400, "Card payments are not available yet");
    const pi = await createDepositIntent({
      accountId: t.stripeAccountId, amountCents: b.depositCents, platformFeeBps: t.platformFeeBps, currency: t.currency,
      bookingId: b.id, bookingCode: b.code, tenantId: t.id, email: b.customer.email,
      description: `${t.name} — deposit ${b.code}`,
    });
    await db.payment.upsert({
      where: { provider_providerRef: { provider: "STRIPE", providerRef: pi.id } },
      create: { tenantId: t.id, bookingId: b.id, provider: "STRIPE", providerRef: pi.id, amountCents: b.depositCents },
      update: {},
    });
    return { clientSecret: pi.client_secret };
  });

  app.post("/bookings/:id/paypal/order", async (req) => {
    const { t, b } = await payableBooking(req, (req.params as { id: string }).id);
    const order = await paypal.createOrder(t, { bookingId: b.id, code: b.code, amountCents: b.depositCents, description: `${t.name} deposit ${b.code}` });
    await db.payment.upsert({
      where: { provider_providerRef: { provider: "PAYPAL", providerRef: order.id } },
      create: { tenantId: t.id, bookingId: b.id, provider: "PAYPAL", providerRef: order.id, amountCents: b.depositCents },
      update: {},
    });
    return { orderId: order.id };
  });

  app.post("/bookings/:id/paypal/capture", async (req) => {
    const { orderId } = z.object({ orderId: z.string() }).parse(req.body);
    const { t, b } = await payableBooking(req, (req.params as { id: string }).id);
    const pending = await db.payment.findUnique({ where: { provider_providerRef: { provider: "PAYPAL", providerRef: orderId } } });
    if (pending?.bookingId !== b.id) throw new HttpError(400, "Order does not belong to this booking");
    const cap = await paypal.captureOrder(t, orderId);
    if (cap.status !== "COMPLETED") throw new HttpError(402, "PayPal payment was not completed");
    await recordSuccess({
      tenantId: t.id, bookingId: b.id, provider: "PAYPAL", providerRef: orderId, method: cap.method,
      amountCents: cap.amount, feeCents: cap.fee, platformFeeCents: 0, netCents: cap.net, raw: { captureId: cap.captureId },
    });
    return { ok: true, code: b.code };
  });

  /** Polled by the site after Stripe redirects/confirms, until the webhook marks the booking paid. */
  app.get("/bookings/:id/status", async (req) => {
    const t = await tenantFor(req);
    const b = await db.booking.findFirst({ where: { id: (req.params as { id: string }).id, tenantId: t.id }, select: { code: true, status: true, paidCents: true, depositCents: true, alert: true } });
    if (!b) throw new HttpError(404, "Booking not found");
    return b;
  });
}
