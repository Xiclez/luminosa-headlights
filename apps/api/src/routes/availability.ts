import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db, type BookingStatus } from "../lib/db.ts";
import { audit, can, HttpError, tenantOf } from "../lib/auth.ts";
import { publish } from "../lib/redis.ts";
import { addDaysStr, settingsOf, todayIn, toMin, weeklyHours, weeklySlots } from "../lib/settings.ts";
import { formatInZone, zonedToUtc } from "../lib/util.ts";
import { availability, blocksBetween } from "../services/bookings.ts";

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const TIME = z.string().regex(/^\d{2}:\d{2}$/);

/**
 * Time off / schedule exceptions. No reason is stored on purpose: a block simply says
 * "not available" for whole days or for a time range on each of those days.
 */
export default async function availabilityRoutes(app: FastifyInstance) {
  app.get("/availability/blocks", { preHandler: can("bookings.read") }, async (req) => {
    const tid = tenantOf(req);
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tid } });
    const q = z.object({ from: DATE.optional(), to: DATE.optional() }).parse(req.query);
    const from = q.from ?? todayIn(t.timezone);
    return blocksBetween(tid, from, q.to ?? "9999-12-31");
  });

  /** Free slots for staff (no 2-hour lead time; `ignore` = the booking being rescheduled). */
  app.get("/availability/slots", { preHandler: can("bookings.read") }, async (req) => {
    const q = z.object({ date: DATE, ignore: z.string().optional() }).parse(req.query);
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    return { date: q.date, slots: await availability(t, q.date, { ignore: q.ignore, minLeadMs: 0 }) };
  });

  /** Weekly working hours (shifts per weekday) + the appointment starts they produce. */
  app.get("/availability/schedule", { preHandler: can("bookings.read") }, async (req) => {
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantOf(req) } });
    const s = settingsOf(t);
    const days = [0, 1, 2, 3, 4, 5, 6];
    return {
      slotMinutes: s.slotMinutes,
      hours: Object.fromEntries(days.map((d) => [d, weeklyHours(s, d)])),
      starts: Object.fromEntries(days.map((d) => [d, weeklySlots(s, d)])),
    };
  });

  app.post("/availability/blocks", { preHandler: can("settings.manage") }, async (req) => {
    const b = z.object({
      startDate: DATE, endDate: DATE,
      startTime: TIME.nullable().optional(), endTime: TIME.nullable().optional(),
    }).parse(req.body);
    if (b.endDate < b.startDate) throw new HttpError(400, "La fecha final es antes de la inicial");
    const partial = !!(b.startTime || b.endTime);
    if (partial && !(b.startTime && b.endTime && b.startTime < b.endTime)) throw new HttpError(400, "Rango de horas inválido");
    const tid = tenantOf(req);
    const t = await db.tenant.findUniqueOrThrow({ where: { id: tid } });

    const block = await db.availabilityBlock.create({
      data: {
        tenantId: tid, startDate: b.startDate, endDate: b.endDate,
        startTime: partial ? b.startTime : null, endTime: partial ? b.endTime : null, createdById: req.auth!.sub,
      },
    });

    // Existing appointments are NOT touched automatically — return them so the owner can reschedule or cancel.
    const active = await db.booking.findMany({
      where: {
        tenantId: tid,
        startsAt: { gte: zonedToUtc(b.startDate, "00:00", t.timezone), lt: zonedToUtc(addDaysStr(b.endDate, 1), "00:00", t.timezone) },
        status: { in: ["PENDING_PAYMENT", "CONFIRMED", "ON_THE_WAY", "IN_PROGRESS"] as BookingStatus[] },
      },
      include: { customer: { select: { name: true, phone: true } } },
      orderBy: { startsAt: "asc" },
    });
    const conflicts = active.filter((x) => {
      if (!partial) return true;
      const start = toMin(formatInZone(x.startsAt, t.timezone, "en", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
      const end = start + Math.round((x.endsAt.getTime() - x.startsAt.getTime()) / 60_000);
      return start < toMin(block.endTime!) && end > toMin(block.startTime!);
    }).map((x) => ({ id: x.id, code: x.code, startsAt: x.startsAt, status: x.status, customer: x.customer.name, phone: x.customer.phone }));

    await audit(req, "availability.block", block.id, b);
    await publish(tid, "availability", { id: block.id });
    return { block, conflicts };
  });

  app.delete("/availability/blocks/:id", { preHandler: can("settings.manage") }, async (req) => {
    const tid = tenantOf(req);
    const r = await db.availabilityBlock.deleteMany({ where: { id: (req.params as { id: string }).id, tenantId: tid } });
    if (!r.count) throw new HttpError(404, "Not found");
    await audit(req, "availability.unblock", (req.params as { id: string }).id);
    await publish(tid, "availability", {});
    return { ok: true };
  });
}
