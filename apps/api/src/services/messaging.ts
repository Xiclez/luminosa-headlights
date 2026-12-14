import { db } from "../lib/db.ts";
import { publish } from "../lib/redis.ts";
import { e164ToNumber, formatInZone, money, render } from "../lib/util.ts";
import { settingsOf } from "../lib/settings.ts";
import { signRebook } from "../lib/jwt.ts";
import { env } from "../config.ts";
import { sendText } from "./evolution.ts";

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
    en: "Hi {{first}} 👋 It's been a year since we restored your headlights. Renewing the UV coating keeps them crystal clear — book a quick re-seal here: {{rebookLink}}",
    es: "¡Hola {{first}}! 👋 Ya pasó un año desde que restauramos tus faros. Renovar la capa UV los mantiene como nuevos; agenda tu resellado aquí: {{rebookLink}}",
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

/** Send a WhatsApp text to a customer and log it in their conversation. */
export async function sendToCustomer(o: {
  tenantId: string; customerId: string; body: string; source: "manual" | "automation" | "campaign"; userId?: string;
}) {
  const [tenant, customer] = await Promise.all([
    db.tenant.findUniqueOrThrow({ where: { id: o.tenantId } }),
    db.customer.findUniqueOrThrow({ where: { id: o.customerId } }),
  ]);
  const conv = await ensureConversation(o.tenantId, o.customerId);
  const msg = await db.message.create({
    data: { conversationId: conv.id, direction: "out", body: o.body, source: o.source, userId: o.userId, status: "queued" },
  });
  let status = "sent", waId: string | undefined;
  try {
    if (!tenant.whatsappInstance || tenant.whatsappState !== "open") throw new Error("WhatsApp not connected");
    const r = await sendText(tenant.whatsappInstance, e164ToNumber(customer.phone), o.body);
    waId = r?.key?.id;
  } catch (e) {
    status = "failed";
    await db.message.update({ where: { id: msg.id }, data: { status } });
    await publish(o.tenantId, "message", { conversationId: conv.id, id: msg.id, status });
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
  const body = render(tpl ? (lang === "es" ? tpl.bodyEs : tpl.bodyEn) : DEFAULT_TEMPLATES[key][lang === "es" ? "es" : "en"], vars);
  return sendToCustomer({ tenantId: booking.tenantId, customerId: booking.customerId, body, source: userId ? "manual" : "automation", userId });
}
