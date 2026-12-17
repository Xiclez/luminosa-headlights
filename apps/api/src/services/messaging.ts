import { db } from "../lib/db.ts";
import { publish } from "../lib/redis.ts";
import { e164ToNumber, formatInZone, money, render } from "../lib/util.ts";
import { settingsOf } from "../lib/settings.ts";
import { signRebook } from "../lib/jwt.ts";
import { env } from "../config.ts";
import { sendText } from "./evolution.ts";
import { gmailReady, sendEmail } from "./gmail.ts";
import { sendSms, smsReady } from "./sms.ts";

export const CHANNELS = ["sms", "email", "whatsapp"] as const;
/** Customer tag set when they text STOP (carriers then block our texts to them); START removes it. */
export const SMS_STOPPED = "sms_stop";
export type Channel = (typeof CHANNELS)[number];

export const TEMPLATE_KEYS = [
  "booking_confirmed", "booking_payment_link", "booking_rescheduled", "reminder_24h", "on_the_way", "completed_invoice",
  "review_request", "review_thanks_good", "review_thanks_bad", "booking_cancelled", "recall_12m",
] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const DEFAULT_TEMPLATES: Record<TemplateKey, { en: string; es: string }> = {
  booking_confirmed: {
    en: "✅ Hi {{first}}! Your booking {{code}} is confirmed.\n📅 {{date}} at {{time}}\n🚗 {{vehicle}}\n📍 {{address}}\n\nDeposit paid: {{paid}} · Balance due on site: {{balance}}.\nReply here anytime if you need to reschedule.",
    es: "✅ ¡Hola {{first}}! Tu cita {{code}} está confirmada.\n📅 {{date}} a las {{time}}\n🚗 {{vehicle}}\n📍 {{address}}\n\nDepósito pagado: {{paid}} · Saldo a pagar en sitio: {{balance}}.\nResponde aquí si necesitas reagendar.",
  },
  reminder_24h: {
    en: "⏰ Reminder: we'll see you tomorrow, {{date}} at {{time}}, at {{address}}. Please have the vehicle accessible. Reply here if anything changed.",
    es: "⏰ Recordatorio: te vemos mañana, {{date}} a las {{time}}, en {{address}}. Ten el vehículo accesible. Responde aquí si algo cambió.",
  },
  on_the_way: {
    en: "🚐 We're on our way to {{address}}! See you in about 20 minutes.",
    es: "🚐 ¡Vamos en camino a {{address}}! Llegamos en unos 20 minutos.",
  },
  completed_invoice: {
    en: "🧾 Invoice {{code}} — {{business}}\n{{lines}}\n──────────\nTotal: {{total}}\nPaid: {{paid}}\nBalance: {{balance}}\n\nThanks {{first}}! Your headlights are good as new 💡",
    es: "🧾 Factura {{code}} — {{business}}\n{{lines}}\n──────────\nTotal: {{total}}\nPagado: {{paid}}\nSaldo: {{balance}}\n\n¡Gracias {{first}}! Tus faros quedaron como nuevos 💡",
  },
  review_request: {
    en: "Hi {{first}}, thanks for choosing {{business}}! How did your headlights turn out? Reply with a number from 1 to 5 ⭐",
    es: "Hola {{first}}, ¡gracias por elegir {{business}}! ¿Cómo quedaron tus faros? Responde con un número del 1 al 5 ⭐",
  },
  review_thanks_good: {
    en: "Thank you so much! 🙏 Would you share it in a quick Google review? It really helps a small business like ours: {{reviewLink}}",
    es: "¡Muchas gracias! 🙏 ¿Nos ayudas con una reseña rápida en Google? Ayuda muchísimo a un negocio pequeño como el nuestro: {{reviewLink}}",
  },
  review_thanks_bad: {
    en: "Thank you for the honest feedback, {{first}} — we're sorry it wasn't perfect. We'll reach out shortly to make it right.",
    es: "Gracias por tu sinceridad, {{first}}. Lamentamos que no quedara perfecto; te contactamos en breve para solucionarlo.",
  },
  booking_payment_link: {
    en: "Hi {{first}}! 👋 Your spot is saved for {{date}} at {{time}} ({{vehicle}}). Pay the {{deposit}} deposit here to confirm it: {{payLink}}",
    es: "¡Hola {{first}}! 👋 Te apartamos el {{date}} a las {{time}} ({{vehicle}}). Paga el depósito de {{deposit}} aquí para confirmarlo: {{payLink}}",
  },
  booking_rescheduled: {
    en: "📅 Your booking {{code}} has been moved to {{date}} at {{time}}.\n📍 {{address}}\nReply here if that time doesn't work for you.",
    es: "📅 Tu cita {{code}} cambió al {{date}} a las {{time}}.\n📍 {{address}}\nResponde aquí si ese horario no te funciona.",
  },
  recall_12m: {
    en: "Hi {{first}} 👋 It's been a year since we restored your headlights — your ceramic protection is good for up to 3 years. Got another vehicle with yellow headlights, or want us to take a quick look at yours? Book here: {{rebookLink}}",
    es: "¡Hola {{first}}! 👋 Ya pasó un año desde que restauramos tus faros; la protección cerámica dura hasta 3 años. ¿Tienes otro vehículo con los faros amarillos o quieres que revisemos los tuyos? Agenda aquí: {{rebookLink}}",
  },
  booking_cancelled: {
    en: "Your booking {{code}} for {{date}} has been cancelled. Reply here if you'd like to pick a new time.",
    es: "Tu cita {{code}} del {{date}} fue cancelada. Responde aquí si quieres elegir otro horario.",
  },
};

export async function ensureConversation(tenantId: string, customerId: string) {
  return db.conversation.upsert({
    where: { tenantId_customerId: { tenantId, customerId } },
    create: { tenantId, customerId },
    update: {},
  });
}

type ChannelTenant = Parameters<typeof gmailReady>[0] & Parameters<typeof sendEmail>[0] & Parameters<typeof sendSms>[0] & { whatsappInstance: string | null; whatsappState: string };

/** The customer's chosen channel first, then whatever else works — e.g. an SMS customer still gets the email while SMS isn't set up. */
export function pickChannel(t: ChannelTenant, c: { channel: string; email: string | null; tags: string[] }, allowed: readonly Channel[] = CHANNELS): Channel | null {
  const ok: Record<Channel, boolean> = {
    sms: smsReady(t) && !c.tags.includes(SMS_STOPPED),
    email: gmailReady(t) && !!c.email,
    whatsapp: !!t.whatsappInstance && t.whatsappState === "open",
  };
  const first = (CHANNELS as readonly string[]).includes(c.channel) ? (c.channel as Channel) : "sms";
  return [first, ...CHANNELS.filter((x) => x !== first)].find((x) => ok[x] && allowed.includes(x)) ?? null;
}

/** Send a text to a customer on their channel (SMS, email or WhatsApp) and log it in their conversation. */
export async function sendToCustomer(o: {
  tenantId: string; customerId: string; body: string; source: "manual" | "automation" | "campaign"; userId?: string; subject?: string;
  channels?: readonly Channel[]; // restrict where this may go
}) {
  const [tenant, customer] = await Promise.all([
    db.tenant.findUniqueOrThrow({ where: { id: o.tenantId } }),
    db.customer.findUniqueOrThrow({ where: { id: o.customerId } }),
  ]);
  const conv = await ensureConversation(o.tenantId, o.customerId);
  const channel = pickChannel(tenant, customer, o.channels);
  const msg = await db.message.create({
    data: { conversationId: conv.id, direction: "out", body: o.body, source: o.source, userId: o.userId, status: "queued", channel: channel ?? customer.channel },
  });
  let status = "sent", waId: string | undefined; // provider message id, for delivery receipts
  try {
    if (!channel) throw new Error("No hay canal disponible para este cliente (conecta Gmail, SMS o WhatsApp en Ajustes → Conexiones)");
    if (channel === "whatsapp") waId = (await sendText(tenant.whatsappInstance!, e164ToNumber(customer.phone), o.body))?.key?.id;
    else if (channel === "email") await sendEmail(tenant, customer.email!, o.subject ?? tenant.name, o.body);
    else waId = (await sendSms(tenant, customer.phone, o.body)).id;
  } catch (e) {
    status = "failed";
    await db.message.update({ where: { id: msg.id }, data: { status } });
    await publish(o.tenantId, "message", { conversationId: conv.id, id: msg.id, status });
    // Twilio 21610: they texted STOP before we saw it — remember, so their next messages go by email instead
    if (channel === "sms" && (e as { code?: number }).code === 21610 && !customer.tags.includes(SMS_STOPPED)) {
      await db.customer.update({ where: { id: customer.id }, data: { tags: [...customer.tags, SMS_STOPPED] } });
    }
    throw e;
  }
  const saved = await db.message.update({ where: { id: msg.id }, data: { status, waId } });
  await db.conversation.update({
    where: { id: conv.id },
    data: { lastMessageAt: new Date(), lastPreview: o.body.slice(0, 120) },
  });
  await publish(o.tenantId, "message", { conversationId: conv.id, message: saved });
  return saved;
}

/** Email subject per template (SMS and WhatsApp have none). */
const SUBJECTS: Record<TemplateKey, { en: string; es: string }> = {
  booking_confirmed: { en: "Your appointment {{code}} is confirmed", es: "Tu cita {{code}} está confirmada" },
  booking_payment_link: { en: "Confirm your appointment with the deposit", es: "Confirma tu cita con el depósito" },
  booking_rescheduled: { en: "Your appointment {{code}} was moved", es: "Tu cita {{code}} cambió de horario" },
  reminder_24h: { en: "Reminder: see you tomorrow at {{time}}", es: "Recordatorio: te vemos mañana a las {{time}}" },
  on_the_way: { en: "We're on our way", es: "Vamos en camino" },
  completed_invoice: { en: "Your receipt {{code}}", es: "Tu recibo {{code}}" },
  review_request: { en: "How did your headlights turn out?", es: "¿Cómo quedaron tus faros?" },
  review_thanks_good: { en: "Thank you!", es: "¡Gracias!" },
  review_thanks_bad: { en: "Thanks for your feedback", es: "Gracias por tu comentario" },
  booking_cancelled: { en: "Your appointment {{code}} was cancelled", es: "Tu cita {{code}} fue cancelada" },
  recall_12m: { en: "One year with clear headlights", es: "Un año con tus faros como nuevos" },
};

/** Build the variables every template can use for a booking. */
export async function bookingVars(bookingId: string) {
  const b = await db.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { customer: true, service: true, tenant: true } });
  const lang = b.customer.lang;
  const tz = b.tenant.timezone;
  const addons = (b.addons as { nameEn: string; nameEs: string; priceCents: number }[]) ?? [];
  const svcName = lang === "es" ? b.service.nameEs : b.service.nameEn;
  const lines = [
    `• ${svcName} — ${money(b.service.priceCents)}`,
    ...addons.map((a) => `• ${lang === "es" ? a.nameEs : a.nameEn} — ${money(a.priceCents)}`),
  ].join("\n");
  return {
    booking: b,
    lang,
    vars: {
      first: b.customer.name.split(" ")[0],
      name: b.customer.name,
      code: b.code,
      business: b.tenant.name,
      date: formatInZone(b.startsAt, tz, lang, { weekday: "long", month: "long", day: "numeric" }),
      time: formatInZone(b.startsAt, tz, lang, { hour: "numeric", minute: "2-digit" }),
      vehicle: [svcName, b.vehicle].filter(Boolean).join(" · "),
      address: [b.address, b.city].filter(Boolean).join(", "),
      total: money(b.totalCents),
      paid: money(b.paidCents),
      balance: money(Math.max(0, b.totalCents - b.paidCents)),
      deposit: money(b.depositCents),
      lines,
      reviewLink: settingsOf(b.tenant).reviewUrl ?? "",
      payLink: `${siteUrl(b.tenant)}/?pay=${b.id}#book`,
      rebookLink: `${siteUrl(b.tenant)}/?rebook=${await signRebook(b.customerId, b.tenantId)}#book`,
    },
  };
}

/** Public site address of a tenant (its own domain when it has one). */
export const siteUrl = (t: { domains: string[] }) => {
  const d = t.domains.find((x) => x !== "localhost");
  return d ? `https://${d}` : env.PUBLIC_URL;
};

export async function sendTemplate(bookingId: string, key: TemplateKey, userId?: string) {
  const { booking, lang, vars } = await bookingVars(bookingId);
  const tpl = await db.messageTemplate.findUnique({ where: { tenantId_key: { tenantId: booking.tenantId, key } } });
  if (tpl && !tpl.enabled) return null;
  const l = lang === "es" ? "es" : "en";
  const body = render(tpl ? (l === "es" ? tpl.bodyEs : tpl.bodyEn) : DEFAULT_TEMPLATES[key][l], vars);
  const subject = `${render(SUBJECTS[key][l], vars)} · ${vars.business}`;
  return sendToCustomer({ tenantId: booking.tenantId, customerId: booking.customerId, body, subject, source: userId ? "manual" : "automation", userId });
}
