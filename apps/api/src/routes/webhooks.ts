import type { FastifyInstance, FastifyRequest } from "fastify";
import type Stripe from "stripe";
import { db } from "../lib/db.ts";
import { HttpError } from "../lib/auth.ts";
import { publish } from "../lib/redis.ts";
import { jidToE164 } from "../lib/util.ts";
import { env } from "../config.ts";
import { stripe, paymentEconomics, accountStatus } from "../services/stripe.ts";
import { recordSuccess } from "../services/payments.ts";
import { extractText, fetchOwner } from "../services/evolution.ts";
import { ensureConversation, sendTemplate, SMS_STOPPED } from "../services/messaging.ts";
import * as sms from "../services/sms.ts";

export default async function webhookRoutes(app: FastifyInstance) {
  // Stripe signs the exact bytes it sent, so keep the raw body in this scope.
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body));

  /**
   * Stripe Connect webhook (endpoint configured for "Connected accounts" events).
   * Source of truth for card / Apple Pay / Google Pay / Cash App Pay deposits.
   */
  app.post("/stripe", async (req, rep) => {
    let event: Stripe.Event;
    try {
      event = stripe().webhooks.constructEvent(req.body as Buffer, req.headers["stripe-signature"] as string, env.STRIPE_WEBHOOK_SECRET);
    } catch {
      return rep.code(400).send({ error: "bad signature" });
    }
    const account = event.account;
    switch (event.type) {
      case "payment_intent.succeeded": {
        const pi = event.data.object;
        const tenant = account ? await db.tenant.findUnique({ where: { stripeAccountId: account } }) : null;
        if (!tenant) break;
        const eco = await paymentEconomics(account!, pi.id);
        await recordSuccess({
          tenantId: tenant.id, bookingId: pi.metadata.booking_id ?? null, provider: "STRIPE", providerRef: pi.id,
          method: eco.method, amountCents: eco.amount, feeCents: eco.stripeFee, platformFeeCents: eco.appFee, netCents: eco.net,
        });
        break;
      }
      case "payment_intent.payment_failed": {
        await db.payment.updateMany({ where: { provider: "STRIPE", providerRef: event.data.object.id, status: "PENDING" }, data: { status: "FAILED" } });
        break;
      }
      case "charge.refunded": {
        const ch = event.data.object;
        const piId = typeof ch.payment_intent === "string" ? ch.payment_intent : ch.payment_intent?.id;
        if (!piId) break;
        const p = await db.payment.findUnique({ where: { provider_providerRef: { provider: "STRIPE", providerRef: piId } } });
        if (!p) break;
        const full = ch.amount_refunded >= ch.amount;
        await db.payment.update({
          where: { id: p.id },
          data: { refundedCents: ch.amount_refunded, status: full ? "REFUNDED" : "PARTIALLY_REFUNDED", netCents: p.netCents - (ch.amount_refunded - p.refundedCents) },
        });
        if (p.bookingId) await db.booking.update({ where: { id: p.bookingId }, data: { paidCents: { decrement: ch.amount_refunded - p.refundedCents } } });
        await publish(p.tenantId, "payment", { refunded: true });
        break;
      }
      case "account.updated": {
        if (!account) break;
        const t = await db.tenant.findUnique({ where: { stripeAccountId: account } });
        if (t) {
          const s = await accountStatus(account);
          await db.tenant.update({ where: { id: t.id }, data: { stripeStatus: s.status } });
        }
        break;
      }
    }
    return { received: true };
  });

  /** Evolution API → us. The secret path segment authenticates the caller (it only exists on the internal network). */
  app.post("/evolution/:secret", async (req) => {
    const { secret } = req.params as { secret: string };
    if (!env.EVOLUTION_WEBHOOK_SECRET || secret !== env.EVOLUTION_WEBHOOK_SECRET) throw new HttpError(404, "Not found");
    const payload = JSON.parse((req.body as Buffer).toString("utf8"));
    const event = String(payload.event ?? "").toLowerCase().replace(/_/g, ".");
    const tenant = await db.tenant.findUnique({ where: { whatsappInstance: payload.instance } });
    if (!tenant) return { ok: true };
    const d = payload.data ?? {};

    if (event === "connection.update") {
      const state = d.state ?? "close";
      const number = state === "open" ? await fetchOwner(tenant.whatsappInstance!).catch(() => null) : undefined;
      await db.tenant.update({ where: { id: tenant.id }, data: { whatsappState: state, ...(number ? { whatsappNumber: number } : {}) } });
      await publish(tenant.id, "whatsapp", { state, number });
    } else if (event === "qrcode.updated") {
      await publish(tenant.id, "whatsapp", { state: "connecting", qr: d.qrcode?.base64, pairingCode: d.qrcode?.pairingCode });
    } else if (event === "messages.upsert") {
      const items = Array.isArray(d) ? d : [d];
      for (const m of items) {
        const jid: string = m.key?.remoteJid ?? "";
        if (!jid.endsWith("@s.whatsapp.net") || m.key?.fromMe) continue; // skip groups, status, our own echoes
        const { kind, body } = extractText(m.message);
        await receive(tenant, { phone: jidToE164(jid), name: m.pushName, body, kind, extId: m.key?.id, channel: "whatsapp" });
      }
    } else if (event === "messages.update") {
      const items = Array.isArray(d) ? d : [d];
      const map: Record<string, string> = { DELIVERY_ACK: "delivered", READ: "read", PLAYED: "read", SERVER_ACK: "sent", ERROR: "failed" };
      for (const u of items) {
        const id = u.keyId ?? u.key?.id;
        const status = map[u.status];
        if (id && status) await db.message.updateMany({ where: { waId: id }, data: { status } });
      }
    }
    return { ok: true };
  });

  // ---------------- Twilio (SMS) ----------------
  // Twilio posts form-encoded bodies and signs them with the tenant's Auth Token (X-Twilio-Signature).
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => done(null, body));

  async function twilioRequest(req: FastifyRequest) {
    const { tenantId } = req.params as { tenantId: string };
    const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
    const params = new URLSearchParams(String(req.body ?? ""));
    // sign check uses the public URL Twilio called (we sit behind Caddy/Traefik)
    if (!tenant || !sms.validSignature(tenant, `${env.PUBLIC_URL}${req.url}`, params, req.headers["x-twilio-signature"] as string | undefined)) {
      throw new HttpError(403, "bad signature");
    }
    return { tenant, p: Object.fromEntries(params) };
  }

  /** Customer texted the business number. Empty TwiML = no auto-reply (Twilio answers STOP/HELP itself). */
  app.post("/twilio/sms/:tenantId", async (req, rep) => {
    const { tenant, p } = await twilioRequest(req);
    const media = Number(p.NumMedia ?? 0);
    await receive(tenant, {
      phone: p.From, body: p.Body || (media ? "📎 (foto/archivo — ábrelo en Twilio)" : ""), kind: media ? "image" : "text",
      extId: p.MessageSid, channel: "sms", optOut: p.OptOutType?.toUpperCase(),
    });
    return rep.type("text/xml").send("<Response></Response>");
  });

  /** Delivery receipts for texts we sent. */
  app.post("/twilio/status/:tenantId", async (req) => {
    const { p } = await twilioRequest(req);
    const status = sms.STATUS[p.MessageStatus];
    if (p.MessageSid && status) {
      await db.message.updateMany({ where: { waId: p.MessageSid, channel: "sms" }, data: { status } });
      if (status === "failed") req.log.warn({ sid: p.MessageSid, code: p.ErrorCode }, "sms not delivered");
    }
    return { ok: true };
  });
}

/** A customer wrote to us (WhatsApp or SMS): log it in their conversation, honour STOP, and handle "reply 1–5" ratings. */
async function receive(tenant: { id: string }, m: { phone: string; name?: string; body: string; kind?: string; extId?: string; channel: "whatsapp" | "sms"; optOut?: string }) {
  if (m.extId && (await db.message.findUnique({ where: { waId: m.extId } }))) return; // provider retry
  const customer = await db.customer.upsert({
    where: { tenantId_phone: { tenantId: tenant.id, phone: m.phone } },
    create: { tenantId: tenant.id, phone: m.phone, name: m.name || m.phone, tags: [`${m.channel}-lead`], channel: m.channel },
    update: {},
  });
  const conv = await ensureConversation(tenant.id, customer.id);
  const body = m.body;
  const msg = await db.message.create({
    data: { conversationId: conv.id, direction: "in", kind: m.kind ?? "text", body, waId: m.extId, source: "customer", status: "delivered", channel: m.channel },
  });
  await db.conversation.update({
    where: { id: conv.id },
    data: { unread: { increment: 1 }, lastMessageAt: new Date(), lastPreview: body.slice(0, 120), status: "OPEN" },
  });
  // SMS: Twilio already recognises the carrier keywords (STOP, END, CANCEL…) and tells us in OptOutType
  const optOut = m.optOut ?? (/^\s*(stop|unsubscribe|baja|cancelar suscripci[oó]n)\s*$/i.test(body) ? "STOP" : undefined);
  if (optOut === "STOP") {
    const tags = m.channel === "sms" && !customer.tags.includes(SMS_STOPPED) ? [...customer.tags, SMS_STOPPED] : customer.tags;
    await db.customer.update({ where: { id: customer.id }, data: { marketingOptIn: false, tags } });
  } else if (optOut === "START" && customer.tags.includes(SMS_STOPPED)) {
    // texts work again; marketing consent stays off until they opt in again
    await db.customer.update({ where: { id: customer.id }, data: { tags: customer.tags.filter((x) => x !== SMS_STOPPED) } });
  }
  // answer to "how did it go? reply 1–5": happy → Google review link, unhappy → owner fixes it privately
  const score = body.trim().match(/^([1-5])(\s*(⭐|\*|estrellas?|stars?))?$/i);
  if (score && customer.tags.includes("review_pending")) {
    const rating = Number(score[1]);
    const last = await db.booking.findFirst({ where: { customerId: customer.id, status: "COMPLETED" }, orderBy: { startsAt: "desc" } });
    await db.customer.update({
      where: { id: customer.id },
      data: { tags: [...customer.tags.filter((x) => !["review_pending", "promoter", "detractor"].includes(x)), rating >= 4 ? "promoter" : "detractor"] },
    });
    if (last) {
      await db.booking.update({ where: { id: last.id }, data: { rating } });
      await sendTemplate(last.id, rating >= 4 ? "review_thanks_good" : "review_thanks_bad").catch(() => {});
    }
    if (rating <= 3) {
      const owner = await db.user.findFirst({ where: { tenantId: tenant.id, role: "OWNER", active: true } });
      await db.conversation.update({ where: { id: conv.id }, data: { status: "OPEN", assigneeId: owner?.id ?? null } });
      await publish(tenant.id, "alert", { conversationId: conv.id, message: `${customer.name} calificó el servicio con ${rating}/5. Revisa el chat.` });
    }
  }
  await publish(tenant.id, "message", { conversationId: conv.id, message: msg, customer: { id: customer.id, name: customer.name } });
}
