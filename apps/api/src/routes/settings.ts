import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../lib/db.ts";
import { audit, can, HttpError, tenantOf } from "../lib/auth.ts";
import { decrypt, encrypt } from "../lib/crypto.ts";
import { signState, verifyState } from "../lib/jwt.ts";
import { env } from "../config.ts";
import { settingsOf } from "../services/bookings.ts";
import { DEFAULT_TEMPLATES, TEMPLATE_KEYS } from "../services/messaging.ts";
import * as evolution from "../services/evolution.ts";
import * as stripeSvc from "../services/stripe.ts";
import * as paypal from "../services/paypal.ts";
import * as gmail from "../services/gmail.ts";
import * as sms from "../services/sms.ts";
import { toE164 } from "../lib/util.ts";

export default async function settingsRoutes(app: FastifyInstance) {
  // ---------------- business settings ----------------

  app.get("/settings", { preHandler: can("settings.manage") }, async (req) => {
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    return {
      name: t.name, slug: t.slug, phone: t.phone, email: t.email, timezone: t.timezone, domains: t.domains,
      settings: settingsOf(t),
    };
  });

  app.patch("/settings", { preHandler: can("settings.manage") }, async (req) => {
    const b = z.object({
      name: z.string().min(1).optional(), phone: z.string().nullable().optional(), email: z.string().email().nullable().optional(),
      timezone: z.string().optional(), domains: z.array(z.string().toLowerCase()).optional(),
      settings: z.object({
        depositCents: z.number().int().min(0), slots: z.array(z.string().regex(/^\d{2}:\d{2}$/)),
        closedWeekdays: z.array(z.number().int().min(0).max(6)), bookingWindowDays: z.number().int().min(1).max(180),
        holdMinutes: z.number().int().min(5).max(120), codePrefix: z.string().min(2).max(6), cities: z.array(z.string()),
        reviewUrl: z.string().url().optional().or(z.literal("")),
        hours: z.record(z.string().regex(/^[0-6]$/), z.array(z.tuple([z.string().regex(/^\d{2}:\d{2}$/), z.string().regex(/^\d{2}:\d{2}$/)]))
          .refine((sh) => sh.every(([a, b]) => a < b), "Each shift must end after it starts")),
        slotMinutes: z.number().int().min(15).max(480),
      }).partial().optional(),
    }).parse(req.body);
    const tid = tenantOf(req);
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tid } });
    await db.tenant.update({ where: { id: tid }, data: { ...b, settings: b.settings ? { ...settingsOf(t), ...b.settings } : undefined } });
    await audit(req, "settings.update", tid, b);
    return { ok: true };
  });

  app.get("/services", { preHandler: can("settings.manage") }, async (req) =>
    db.service.findMany({ where: { tenantId: tenantOf(req) }, orderBy: { sort: "asc" } }));

  app.put("/services/:key", { preHandler: can("settings.manage") }, async (req) => {
    const key = (req.params as { key: string }).key;
    const b = z.object({
      nameEn: z.string(), nameEs: z.string(), priceCents: z.number().int().min(0), durationMin: z.number().int().min(15),
      isAddon: z.boolean().default(false), active: z.boolean().default(true), sort: z.number().int().default(0),
    }).parse(req.body);
    const tid = tenantOf(req);
    return db.service.upsert({ where: { tenantId_key: { tenantId: tid, key } }, create: { ...b, key, tenantId: tid }, update: b });
  });

  app.get("/templates", { preHandler: can("settings.manage") }, async (req) => {
    const saved = await db.messageTemplate.findMany({ where: { tenantId: tenantOf(req) } });
    return TEMPLATE_KEYS.map((key) => {
      const s = saved.find((x) => x.key === key);
      return { key, bodyEn: s?.bodyEn ?? DEFAULT_TEMPLATES[key].en, bodyEs: s?.bodyEs ?? DEFAULT_TEMPLATES[key].es, enabled: s?.enabled ?? true };
    });
  });

  app.put("/templates/:key", { preHandler: can("settings.manage") }, async (req) => {
    const key = z.enum(TEMPLATE_KEYS).parse((req.params as { key: string }).key);
    const b = z.object({ bodyEn: z.string().min(1), bodyEs: z.string().min(1), enabled: z.boolean() }).parse(req.body);
    const tid = tenantOf(req);
    return db.messageTemplate.upsert({ where: { tenantId_key: { tenantId: tid, key } }, create: { ...b, key, tenantId: tid }, update: b });
  });

  // ---------------- integrations overview ----------------

  app.get("/integrations", { preHandler: can("integrations.manage") }, async (req) => {
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    return {
      whatsapp: { instance: t.whatsappInstance, state: t.whatsappState, number: t.whatsappNumber, configured: !!env.EVOLUTION_API_KEY },
      stripe: { accountId: t.stripeAccountId, status: t.stripeStatus, platformFeeBps: t.platformFeeBps, configured: !!env.STRIPE_SECRET_KEY },
      paypal: { clientId: t.paypalClientId, env: t.paypalEnv, connected: !!(t.paypalClientId && t.paypalSecretEnc) },
      gmail: { address: t.gmailAddress, state: t.gmailState, configured: gmail.gmailConfigured() },
      sms: { ready: sms.smsReady(t), accountSid: t.twilioAccountSid, from: t.twilioFrom, connected: !!(t.twilioAccountSid && t.twilioAuthEnc) },
    };
  });

  // ---------------- Gmail (OAuth) ----------------

  /** Returns Google's consent URL; the owner signs in with the business Gmail and allows "send email". */
  app.post("/integrations/gmail/connect", { preHandler: can("integrations.manage") }, async (req) => {
    if (!gmail.gmailConfigured()) throw new HttpError(400, "La plataforma aún no tiene GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET");
    const state = await signState({ tid: tenantOf(req), uid: req.auth!.sub });
    await audit(req, "gmail.connect");
    return { url: gmail.authUrl(state) };
  });

  /** Google redirects the browser here (no bearer token) — the signed state identifies the tenant. */
  app.get("/integrations/gmail/callback", async (req, rep) => {
    const q = z.object({ state: z.string(), code: z.string().optional(), error: z.string().optional() }).parse(req.query);
    const back = (r: string) => rep.redirect(`${env.ADMIN_URL}/settings/connections?gmail=${r}`);
    let tid: string;
    try { tid = (await verifyState(q.state)).tid; } catch { return back("expired"); }
    if (q.error || !q.code) return back("cancelled");
    try { await gmail.connect(tid, q.code); } catch (e) { req.log.warn(e, "gmail connect failed"); return back("error"); }
    return back("done");
  });

  /** Sends a test email to the connected address itself. */
  app.post("/integrations/gmail/test", { preHandler: can("integrations.manage") }, async (req) => {
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    if (!gmail.gmailReady(t)) throw new HttpError(400, "Gmail no está conectado");
    await gmail.sendEmail(t, t.gmailAddress!, `Prueba · ${t.name}`, "✅ Gmail está conectado. Así les llegarán las confirmaciones y recordatorios a tus clientes.");
    return { ok: true, to: t.gmailAddress };
  });

  app.delete("/integrations/gmail", { preHandler: can("integrations.manage") }, async (req) => {
    await gmail.disconnect(tenantOf(req));
    await audit(req, "gmail.disconnect");
    return { ok: true };
  });

  // ---------------- SMS (Twilio) ----------------

  /** Owner pastes the Account SID + Auth Token from console.twilio.com; we verify them and return the numbers to pick from. */
  app.put("/integrations/sms", { preHandler: can("integrations.manage") }, async (req) => {
    const b = z.object({ accountSid: z.string().trim().regex(/^AC[0-9a-f]{32}$/i, "El Account SID empieza con AC y tiene 34 caracteres"), authToken: z.string().trim().min(32) }).parse(req.body);
    const acct = await sms.verifyAccount(b.accountSid, b.authToken).catch((e) => { throw new HttpError(400, e.message); });
    const numbers = await sms.listNumbers(b.accountSid, b.authToken);
    await db.tenant.update({ where: { id: tenantOf(req) }, data: { twilioAccountSid: b.accountSid, twilioAuthEnc: encrypt(b.authToken), twilioFrom: null } });
    await audit(req, "sms.connect", b.accountSid);
    return { ...acct, numbers };
  });

  app.get("/integrations/sms/numbers", { preHandler: can("integrations.manage") }, async (req) => {
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    if (!t.twilioAccountSid || !t.twilioAuthEnc) throw new HttpError(400, "Twilio no está conectado");
    return sms.listNumbers(t.twilioAccountSid, decrypt(t.twilioAuthEnc));
  });

  /** Use this number to send, and point its incoming texts at our webhook. */
  app.put("/integrations/sms/number", { preHandler: can("integrations.manage") }, async (req) => {
    const { sid } = z.object({ sid: z.string().regex(/^PN[0-9a-f]{32}$/i) }).parse(req.body);
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    const from = await sms.useNumber(t, sid).catch((e) => { throw new HttpError(400, e.message); });
    await db.tenant.update({ where: { id: t.id }, data: { twilioFrom: from } });
    await audit(req, "sms.number", from);
    return { ok: true, from };
  });

  app.post("/integrations/sms/test", { preHandler: can("integrations.manage") }, async (req) => {
    const { to } = z.object({ to: z.string().min(7) }).parse(req.body);
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    const phone = toE164(to);
    if (!phone) throw new HttpError(400, "Número no válido");
    await sms.sendSms(t, phone, `✅ ${t.name}: SMS connected. Your customers will get confirmations and reminders from this number.`)
      .catch((e) => { throw new HttpError(400, e.message); });
    return { ok: true, to: phone };
  });

  /** Stops using Twilio here. The number's webhook stays pointed at us until changed in Twilio; we just ignore it (bad signature). */
  app.delete("/integrations/sms", { preHandler: can("integrations.manage") }, async (req) => {
    await db.tenant.update({ where: { id: tenantOf(req) }, data: { twilioAccountSid: null, twilioAuthEnc: null, twilioFrom: null } });
    await audit(req, "sms.disconnect");
    return { ok: true };
  });

  // ---------------- WhatsApp (Evolution API) ----------------

  /** Creates the tenant's instance on first use and returns a QR (or pairing code) to link the phone. */
  app.post("/integrations/whatsapp/connect", { preHandler: can("integrations.manage") }, async (req) => {
    const { phoneNumber } = z.object({ phoneNumber: z.string().optional() }).parse(req.body ?? {});
    const tid = tenantOf(req);
    let t = await db.tenant.findUniqueOrThrow({ where: { id: tid } });
    if (!t.whatsappInstance) {
      const name = `t_${t.slug}_${Date.now().toString(36)}`;
      await evolution.createInstance(name);
      t = await db.tenant.update({ where: { id: tid }, data: { whatsappInstance: name, whatsappState: "connecting" } });
    }
    const state = await evolution.connectionState(t.whatsappInstance!).catch(() => "close");
    if (state === "open") return { state };
    const r = await evolution.connect(t.whatsappInstance!, phoneNumber?.replace(/\D/g, ""));
    await audit(req, "whatsapp.connect", t.whatsappInstance!);
    return { state: "connecting", qr: r.base64, pairingCode: r.pairingCode };
  });

  app.get("/integrations/whatsapp/status", { preHandler: can("integrations.manage") }, async (req) => {
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    if (!t.whatsappInstance) return { state: "disconnected" };
    const state = await evolution.connectionState(t.whatsappInstance).catch(() => "close");
    const number = state === "open" ? await evolution.fetchOwner(t.whatsappInstance).catch(() => t.whatsappNumber) : t.whatsappNumber;
    await db.tenant.update({ where: { id: t.id }, data: { whatsappState: state, whatsappNumber: number } });
    return { state, number };
  });

  /** Unlink the phone; a different number can then be linked with a new QR. */
  app.post("/integrations/whatsapp/logout", { preHandler: can("integrations.manage") }, async (req) => {
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    if (t.whatsappInstance) {
      await evolution.logout(t.whatsappInstance).catch(() => {});
      await evolution.deleteInstance(t.whatsappInstance).catch(() => {});
    }
    await db.tenant.update({ where: { id: t.id }, data: { whatsappInstance: null, whatsappState: "disconnected", whatsappNumber: null } });
    await audit(req, "whatsapp.logout", t.id);
    return { ok: true };
  });

  // ---------------- Stripe Connect ----------------

  /** Starts (or resumes) Stripe-hosted onboarding. The business signs in / signs up on stripe.com — no keys pasted here. */
  app.post("/integrations/stripe/onboard", { preHandler: can("integrations.manage") }, async (req) => {
    const tid = tenantOf(req);
    let t = await db.tenant.findUniqueOrThrow({ where: { id: tid } });
    if (!t.stripeAccountId) {
      const id = await stripeSvc.createConnectedAccount({ name: t.name, email: t.email });
      t = await db.tenant.update({ where: { id: tid }, data: { stripeAccountId: id, stripeStatus: "onboarding" } });
    }
    const state = await signState({ tid, uid: req.auth!.sub });
    const back = `${env.PUBLIC_URL}/api/admin/integrations/stripe/return?state=${encodeURIComponent(state)}`;
    const url = await stripeSvc.onboardingLink(t.stripeAccountId!, `${back}&refresh=1`, back);
    await audit(req, "stripe.onboard", t.stripeAccountId!);
    return { url };
  });

  /** Stripe redirects the browser here (no bearer token) — the signed state identifies the tenant. */
  app.get("/integrations/stripe/return", async (req, rep) => {
    const q = z.object({ state: z.string(), refresh: z.string().optional() }).parse(req.query);
    let tid: string;
    try { tid = (await verifyState(q.state)).tid; } catch { return rep.redirect(`${env.ADMIN_URL}/settings/connections?stripe=expired`); }
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tid } });
    if (t.stripeAccountId) {
      const s = await stripeSvc.accountStatus(t.stripeAccountId);
      await db.tenant.update({ where: { id: tid }, data: { stripeStatus: s.status } });
    }
    return rep.redirect(`${env.ADMIN_URL}/settings/connections?stripe=${q.refresh ? "retry" : "done"}`);
  });

  app.post("/integrations/stripe/refresh", { preHandler: can("integrations.manage") }, async (req) => {
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    if (!t.stripeAccountId) throw new HttpError(400, "Stripe not connected");
    const s = await stripeSvc.accountStatus(t.stripeAccountId);
    await db.tenant.update({ where: { id: t.id }, data: { stripeStatus: s.status } });
    return s;
  });

  /** Platform fee is the platform owner's decision, not the tenant's. */
  app.patch("/integrations/stripe/fee", { preHandler: can("integrations.manage") }, async (req) => {
    if (req.auth!.role !== "SUPERADMIN") throw new HttpError(403, "Only the platform operator can change the platform fee");
    const { platformFeeBps } = z.object({ platformFeeBps: z.number().int().min(0).max(2000) }).parse(req.body);
    await db.tenant.update({ where: { id: tenantOf(req) }, data: { platformFeeBps } });
    return { ok: true };
  });

  // ---------------- PayPal / Venmo ----------------

  app.put("/integrations/paypal", { preHandler: can("integrations.manage") }, async (req) => {
    const b = z.object({ clientId: z.string().min(10), secret: z.string().min(10) }).parse(req.body);
    // the owner shouldn't need to know what "sandbox" means: try live first, then sandbox
    let creds = { paypalClientId: b.clientId, paypalSecretEnc: encrypt(b.secret), paypalEnv: "live" };
    const ok = await paypal.verifyCredentials(creds).catch(() => false);
    if (!ok) {
      creds = { ...creds, paypalEnv: "sandbox" };
      await paypal.verifyCredentials(creds).catch(() => { throw new HttpError(400, "PayPal no aceptó esas credenciales. Revisa el Client ID y el Secret."); });
    }
    await db.tenant.update({ where: { id: tenantOf(req) }, data: creds });
    await audit(req, "paypal.connect", b.clientId);
    return { ok: true, env: creds.paypalEnv };
  });

  app.delete("/integrations/paypal", { preHandler: can("integrations.manage") }, async (req) => {
    await db.tenant.update({ where: { id: tenantOf(req) }, data: { paypalClientId: null, paypalSecretEnc: null } });
    await audit(req, "paypal.disconnect");
    return { ok: true };
  });

  app.get("/audit", { preHandler: can("settings.manage") }, async (req) =>
    db.auditLog.findMany({ where: { tenantId: tenantOf(req) }, orderBy: { createdAt: "desc" }, take: 200 }));
}
