import { db, type PaymentProvider } from "../lib/db.ts";
import { publish } from "../lib/redis.ts";
import { markDepositPaid } from "./bookings.ts";

/**
 * Record a successful payment exactly once (webhooks retry, and PayPal capture + webhook can race).
 * Only the call that flips the row to SUCCEEDED confirms the booking.
 */
export async function recordSuccess(p: {
  tenantId: string; bookingId: string | null; provider: PaymentProvider; providerRef: string; method: string;
  amountCents: number; feeCents: number; platformFeeCents: number; netCents: number; raw?: unknown;
}) {
  const existing = await db.payment.findUnique({ where: { provider_providerRef: { provider: p.provider, providerRef: p.providerRef } } });
  if (existing?.status === "SUCCEEDED") return existing;
  const data = {
    tenantId: p.tenantId, bookingId: p.bookingId, provider: p.provider, providerRef: p.providerRef, method: p.method,
    status: "SUCCEEDED" as const, amountCents: p.amountCents, feeCents: p.feeCents, platformFeeCents: p.platformFeeCents,
    netCents: p.netCents, paidAt: new Date(), raw: (p.raw ?? undefined) as object,
  };
  // conditional update guards against two concurrent deliveries both confirming
  const flipped = existing
    ? await db.payment.updateMany({ where: { id: existing.id, status: { not: "SUCCEEDED" } }, data })
    : await db.payment.create({ data }).then(() => ({ count: 1 })).catch(() => ({ count: 0 }));
  if (flipped.count && p.bookingId) await markDepositPaid(p.bookingId, p.amountCents);
  await publish(p.tenantId, "payment", { provider: p.provider, amountCents: p.amountCents });
  return db.payment.findUnique({ where: { provider_providerRef: { provider: p.provider, providerRef: p.providerRef } } });
}
