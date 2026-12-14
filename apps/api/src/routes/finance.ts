import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db, type PaymentStatus } from "../lib/db.ts";
import { can, tenantOf } from "../lib/auth.ts";

/**
 * Sales dashboard. Gross = money collected; fees = Stripe/PayPal processing + platform fee;
 * net = what actually lands in the business's bank (gross − fees − refunds).
 */
export default async function financeRoutes(app: FastifyInstance) {
  app.get("/finance/summary", { preHandler: can("finance.read") }, async (req) => {
    const q = z.object({ from: z.coerce.date(), to: z.coerce.date(), tz: z.string().default("America/Chicago") }).parse(req.query);
    const tid = tenantOf(req);
    const range = { tenantId: tid, status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"] as PaymentStatus[] }, paidAt: { gte: q.from, lt: q.to } };

    const [totals, byProvider, byMethod, daily, bookings, upcoming] = await Promise.all([
      db.payment.aggregate({ where: range, _sum: { amountCents: true, feeCents: true, platformFeeCents: true, refundedCents: true, netCents: true }, _count: true }),
      db.payment.groupBy({ by: ["provider"], where: range, _sum: { amountCents: true, feeCents: true, netCents: true }, _count: true }),
      db.payment.groupBy({ by: ["method"], where: range, _sum: { amountCents: true }, _count: true }),
      db.$queryRaw<{ day: string; gross: bigint; fees: bigint; net: bigint }[]>`
        SELECT to_char(date_trunc('day', "paidAt" AT TIME ZONE 'UTC' AT TIME ZONE ${q.tz}), 'YYYY-MM-DD') AS day,
               SUM("amountCents")::bigint AS gross,
               SUM("feeCents" + "platformFeeCents")::bigint AS fees,
               SUM("netCents")::bigint AS net
        FROM "Payment"
        WHERE "tenantId" = ${tid} AND status IN ('SUCCEEDED','PARTIALLY_REFUNDED','REFUNDED')
          AND "paidAt" >= ${q.from} AND "paidAt" < ${q.to}
        GROUP BY 1 ORDER BY 1`,
      db.booking.groupBy({ by: ["status"], where: { tenantId: tid, startsAt: { gte: q.from, lt: q.to } }, _count: true, _sum: { totalCents: true } }),
      // booked work not yet collected: the balance techs will collect on site
      db.booking.aggregate({ where: { tenantId: tid, status: { in: ["CONFIRMED", "ON_THE_WAY", "IN_PROGRESS"] } }, _sum: { totalCents: true, paidCents: true }, _count: true }),
    ]);

    const s = totals._sum ?? {};
    const completed = bookings.find((b) => b.status === "COMPLETED");
    return {
      gross: s.amountCents ?? 0,
      processingFees: s.feeCents ?? 0,
      platformFees: s.platformFeeCents ?? 0,
      refunds: s.refundedCents ?? 0,
      net: s.netCents ?? 0,
      payments: totals._count,
      averageTicket: completed?._count ? Math.round((completed._sum.totalCents ?? 0) / completed._count) : 0,
      byProvider: byProvider.map((p) => ({ provider: p.provider, gross: p._sum?.amountCents ?? 0, fees: p._sum?.feeCents ?? 0, net: p._sum?.netCents ?? 0, count: p._count })),
      byMethod: byMethod.map((m) => ({ method: m.method ?? "other", gross: m._sum?.amountCents ?? 0, count: m._count })),
      daily: daily.map((d) => ({ day: d.day, gross: Number(d.gross), fees: Number(d.fees), net: Number(d.net) })),
      bookingsByStatus: bookings.map((b) => ({ status: b.status, count: b._count, value: b._sum.totalCents ?? 0 })),
      pipeline: { count: upcoming._count, outstanding: (upcoming._sum.totalCents ?? 0) - (upcoming._sum.paidCents ?? 0) },
    };
  });

  app.get("/finance/payments", { preHandler: can("finance.read") }, async (req) => {
    const q = z.object({ from: z.coerce.date(), to: z.coerce.date() }).parse(req.query);
    return db.payment.findMany({
      where: { tenantId: tenantOf(req), paidAt: { gte: q.from, lt: q.to } }, orderBy: { paidAt: "desc" }, take: 500,
      select: {
        id: true, provider: true, method: true, status: true, amountCents: true, feeCents: true, platformFeeCents: true, refundedCents: true, netCents: true, paidAt: true,
        booking: { select: { code: true, customer: { select: { name: true } } } },
      },
    });
  });
}
