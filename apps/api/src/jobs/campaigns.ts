import { db, type Prisma } from "../lib/db.ts";
import { publish } from "../lib/redis.ts";
import { render } from "../lib/util.ts";
import { sendToCustomer } from "../services/messaging.ts";

export type Audience = { tags?: string[]; lang?: "en" | "es"; lastBookingBeforeDays?: number; hasBooked?: boolean };

/** Only customers who haven't opted out. "lastBookingBeforeDays" = win-back: last visit older than N days. */
export function audienceWhere(tenantId: string, a: Audience): Prisma.CustomerWhereInput {
  const and: Prisma.CustomerWhereInput[] = [{ tenantId, marketingOptIn: true }];
  if (a.tags?.length) and.push({ tags: { hasSome: a.tags } });
  if (a.lang) and.push({ lang: a.lang });
  if (a.hasBooked) and.push({ bookings: { some: { status: "COMPLETED" } } });
  if (a.lastBookingBeforeDays) {
    const cutoff = new Date(Date.now() - a.lastBookingBeforeDays * 86400_000);
    and.push({ bookings: { some: {} } }, { bookings: { none: { startsAt: { gte: cutoff } } } });
  }
  return { AND: and };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Broadcasts go out one by one with a randomized gap. WhatsApp bans numbers that blast
 * identical messages quickly; Evolution (Baileys) is an unofficial client, so stay conservative.
 */
export async function runCampaign(campaignId: string) {
  const c = await db.campaign.findUniqueOrThrow({ where: { id: campaignId } });
  if (c.status === "CANCELLED" || c.status === "SENT") return;
  const recipients = await db.customer.findMany({ where: audienceWhere(c.tenantId, c.audience as Audience), select: { id: true, name: true, lang: true } });
  await db.campaign.update({ where: { id: c.id }, data: { status: "SENDING", totalCount: recipients.length } });
  let sent = 0, failed = 0;
  for (const r of recipients) {
    const fresh = await db.campaign.findUnique({ where: { id: c.id }, select: { status: true } });
    if (fresh?.status === "CANCELLED") break;
    try {
      const text = r.lang === "en" && c.bodyEn ? c.bodyEn : c.body;
      const body = render(text, { first: r.name.split(" ")[0], name: r.name });
      // promos stay on text channels: bulk email would need a one-click unsubscribe (CAN-SPAM)
      await sendToCustomer({ tenantId: c.tenantId, customerId: r.id, body, source: "campaign", channels: ["sms", "whatsapp"] });
      sent++;
    } catch {
      failed++;
    }
    await db.campaign.update({ where: { id: c.id }, data: { sentCount: sent, failedCount: failed } });
    await publish(c.tenantId, "campaign", { id: c.id, sent, failed, total: recipients.length });
    await sleep(6000 + Math.random() * 9000);
  }
  await db.campaign.updateMany({ where: { id: c.id, status: "SENDING" }, data: { status: "SENT" } });
}
