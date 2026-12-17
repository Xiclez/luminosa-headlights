import { db, type Booking, type BookingStatus, type Tenant } from "../lib/db.ts";
import { notifyQueue, publish } from "../lib/redis.ts";
import { toE164, zonedToUtc } from "../lib/util.ts";
import { bookingCode } from "../lib/crypto.ts";
import { HttpError } from "../lib/auth.ts";
import type { TemplateKey } from "./messaging.ts";

export { DEFAULT_SETTINGS, settingsOf, type TenantSettings } from "../lib/settings.ts";
import { addDaysStr, openSlots, settingsOf, todayIn } from "../lib/settings.ts";

/** Statuses that occupy a slot. Unpaid holds count only until they expire. */
export const blockingWhere = () => ({
  OR: [
    { status: { in: ["CONFIRMED", "ON_THE_WAY", "IN_PROGRESS"] as BookingStatus[] } },
    { status: "PENDING_PAYMENT" as const, holdExpiresAt: { gt: new Date() } },
  ],
});

export const blocksBetween = (tenantId: string, from: string, to: string) =>
  db.availabilityBlock.findMany({ where: { tenantId, startDate: { lte: to }, endDate: { gte: from } }, orderBy: { startDate: "asc" } });

/** Free slots for one tenant-local date ("YYYY-MM-DD"): weekly schedule − time off − taken.
 *  `ignore` = a booking that shouldn't count as taking its own slot (rescheduling, replacing a hold). */
export async function availability(t: Tenant, date: string, opts: { ignore?: string; minLeadMs?: number } = {}) {
  const s = settingsOf(t);
  const times = openSlots(s, date, await blocksBetween(t.id, date, date));
  if (!times.length) return [];
  const starts = times.map((hm) => ({ hm, at: zonedToUtc(date, hm, t.timezone) }));
  const taken = await db.booking.findMany({
    where: { tenantId: t.id, startsAt: { in: starts.map((x) => x.at) }, ...blockingWhere(), ...(opts.ignore ? { NOT: { id: opts.ignore } } : {}) },
    select: { startsAt: true },
  });
  const takenSet = new Set(taken.map((b) => b.startsAt.getTime()));
  const minLead = Date.now() + (opts.minLeadMs ?? 2 * 3600_000); // customers: no bookings less than 2h out
  return starts.map(({ hm, at }) => ({ time: hm, startsAt: at.toISOString(), available: !takenSet.has(at.getTime()) && at.getTime() > minLead }));
}

/** Dates inside the booking window with no working hours at all (weekly closed day or full-day time off). */
export async function closedDates(t: Tenant) {
  const s = settingsOf(t);
  const from = addDaysStr(todayIn(t.timezone), 1);
  const to = addDaysStr(from, s.bookingWindowDays - 1);
  const blocks = await blocksBetween(t.id, from, to);
  const out: string[] = [];
  for (let d = from; d <= to; d = addDaysStr(d, 1)) if (!openSlots(s, d, blocks).length) out.push(d);
  return out;
}

export function queueTemplate(bookingId: string, key: TemplateKey, delayMs = 0) {
  return notifyQueue.add("template", { bookingId, key }, {
    delay: Math.max(0, delayMs),
    jobId: `${key}-${bookingId}`, // idempotent: one of each per booking
    attempts: 4, backoff: { type: "exponential", delay: 30_000 },
    removeOnComplete: 500, removeOnFail: 1000,
  });
}

export async function scheduleReminders(bookingId: string, startsAt: Date) {
  const job = await notifyQueue.getJob(`reminder_24h-${bookingId}`);
  if (job) await job.remove().catch(() => {});
  const delay = startsAt.getTime() - 24 * 3600_000 - Date.now();
  if (delay > 0) await queueTemplate(bookingId, "reminder_24h", delay);
}

export type NewBooking = {
  service: string; addons: string[]; date: string; time: string;
  name: string; phone: string; email?: string; address: string; city?: string; notes?: string; vehicle?: string;
  lang: "en" | "es"; marketingOptIn?: boolean; channel?: "sms" | "email" | "whatsapp";
  acceptTerms?: boolean; // customer ticked "I accept the Privacy Policy & Terms" (public site)
};

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const lockSlot = (tx: Tx, tenantId: string, at: Date) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${tenantId + at.toISOString()}))`;

/**
 * One place that creates bookings (public site and admin), always behind the per-slot lock.
 * - `replaceHold`: the visitor's own earlier unpaid hold (they went back and edited) is released, not counted as a clash.
 * - `confirmed`: admin booking without deposit; otherwise an unpaid hold that expires after `holdMinutes`.
 */
export async function createBooking(t: Tenant, body: NewBooking, opts: { replaceHold?: string; confirmed?: boolean; holdMinutes?: number; staff?: boolean } = {}) {
  const s = settingsOf(t);
  const phone = toE164(body.phone);
  if (!phone) throw new HttpError(400, "Invalid phone number");
  const services = await db.service.findMany({ where: { tenantId: t.id, active: true, key: { in: [body.service, ...body.addons] } } });
  const main = services.find((x) => x.key === body.service && !x.isAddon);
  if (!main) throw new HttpError(400, "Unknown service");
  const addons = services.filter((x) => x.isAddon && body.addons.includes(x.key));

  const slot = (await availability(t, body.date, { ignore: opts.replaceHold, minLeadMs: opts.staff ? 0 : undefined })).find((x) => x.time === body.time);
  if (!slot?.available) throw new HttpError(409, "That time isn't available — please pick another.");
  const startsAt = zonedToUtc(body.date, body.time, t.timezone);
  const duration = main.durationMin + addons.reduce((m, x) => m + x.durationMin, 0);
  const totalCents = main.priceCents + addons.reduce((m, x) => m + x.priceCents, 0);

  const booking = await db.$transaction(async (tx) => {
    await lockSlot(tx, t.id, startsAt);
    if (opts.replaceHold) {
      // only an unpaid, never-paid hold of this tenant can be replaced
      await tx.booking.updateMany({
        where: { id: opts.replaceHold, tenantId: t.id, status: "PENDING_PAYMENT", paidCents: 0 },
        data: { status: "CANCELLED" }, // keeps holdExpiresAt: marks it as "replaced", hidden from the agenda
      });
    }
    const clash = await tx.booking.findFirst({ where: { tenantId: t.id, startsAt, ...blockingWhere() } });
    if (clash) throw new HttpError(409, "That time was just taken — please pick another.");
    const consent = body.marketingOptIn === true;
    const customer = await tx.customer.upsert({
      where: { tenantId_phone: { tenantId: t.id, phone } },
      create: { tenantId: t.id, phone, name: body.name, email: body.email || null, lang: body.lang, channel: body.channel ?? "sms", marketingOptIn: consent, optInAt: consent ? new Date() : null },
      // consent can be given here, never silently taken away (STOP handles opt-out)
      update: { name: body.name, email: body.email || undefined, lang: body.lang, channel: body.channel, ...(consent ? { marketingOptIn: true, optInAt: new Date() } : {}) },
    });
    return tx.booking.create({
      data: {
        tenantId: t.id, code: bookingCode(s.codePrefix), customerId: customer.id, serviceId: main.id,
        addons: addons.map((x) => ({ key: x.key, nameEn: x.nameEn, nameEs: x.nameEs, priceCents: x.priceCents })),
        vehicle: body.vehicle || null, address: body.address, city: body.city, notes: body.notes,
        termsAcceptedAt: body.acceptTerms ? new Date() : null,
        startsAt, endsAt: new Date(startsAt.getTime() + duration * 60_000),
        totalCents, depositCents: Math.min(s.depositCents, totalCents),
        status: opts.confirmed ? "CONFIRMED" : "PENDING_PAYMENT",
        holdExpiresAt: opts.confirmed ? null : new Date(Date.now() + (opts.holdMinutes ?? s.holdMinutes) * 60_000),
      },
    });
  });
  if (opts.confirmed) {
    await queueTemplate(booking.id, "booking_confirmed");
    await scheduleReminders(booking.id, booking.startsAt);
    await publish(t.id, "booking", { id: booking.id, status: booking.status });
  }
  return booking;
}

/** Move a booking to another free slot (same lock as new bookings) and tell the customer. */
export async function rescheduleBooking(t: Tenant, b: Booking, date: string, time: string, notify = true) {
  const slot = (await availability(t, date, { ignore: b.id, minLeadMs: 0 })).find((x) => x.time === time);
  if (!slot?.available) throw new HttpError(409, "Ese horario no está disponible");
  const startsAt = zonedToUtc(date, time, t.timezone);
  const dur = b.endsAt.getTime() - b.startsAt.getTime();
  const paidEnough = b.paidCents >= b.depositCents;
  const updated = await db.$transaction(async (tx) => {
    await lockSlot(tx, t.id, startsAt);
    const clash = await tx.booking.findFirst({ where: { tenantId: t.id, startsAt, NOT: { id: b.id }, ...blockingWhere() } });
    if (clash) throw new HttpError(409, "Ese horario se acaba de ocupar");
    return tx.booking.update({
      where: { id: b.id },
      data: {
        startsAt, endsAt: new Date(startsAt.getTime() + dur), alert: null,
        // a paid booking that was stuck on a conflict becomes a normal confirmed job again
        ...(b.status === "PENDING_PAYMENT" && paidEnough ? { status: "CONFIRMED" as const, holdExpiresAt: null } : {}),
      },
    });
  });
  await scheduleReminders(b.id, startsAt);
  if (notify) {
    await (await notifyQueue.getJob(`booking_rescheduled-${b.id}`))?.remove().catch(() => {});
    await queueTemplate(b.id, "booking_rescheduled");
  }
  await publish(t.id, "booking", { id: b.id, status: updated.status });
  return updated;
}

/** Called by payment webhooks once money has actually landed. Idempotent. */
export async function markDepositPaid(bookingId: string, paidCents: number) {
  const b = await db.booking.findUnique({ where: { id: bookingId } });
  if (!b) return;
  // Money can land after the hold expired (slow 3-D Secure, Cash App…) and someone else took the slot,
  // or after the visitor replaced this hold. Never double-book: keep the money, flag it for the owner.
  const clash = await db.booking.findFirst({ where: { tenantId: b.tenantId, startsAt: b.startsAt, NOT: { id: b.id }, ...blockingWhere() } });
  if (b.status === "CANCELLED" || (b.status === "PENDING_PAYMENT" && clash)) {
    const alert = clash
      ? "Pagó el depósito, pero ese horario ya estaba ocupado. Reprograma la cita."
      : "Pagó el depósito de una cita que ya estaba cancelada. Reprograma o reembolsa.";
    await db.booking.update({
      where: { id: b.id },
      data: { paidCents: { increment: paidCents }, holdExpiresAt: null, alert, ...(b.status === "CANCELLED" ? { status: "PENDING_PAYMENT" as const } : {}) },
    });
    await publish(b.tenantId, "alert", { bookingId: b.id, code: b.code, message: alert });
    return;
  }
  const firstConfirmation = b.status === "PENDING_PAYMENT";
  const updated = await db.booking.update({
    where: { id: bookingId },
    data: { paidCents: { increment: paidCents }, status: firstConfirmation ? "CONFIRMED" : undefined, holdExpiresAt: null },
  });
  await publish(b.tenantId, "booking", { id: b.id, status: updated.status, isNew: firstConfirmation });
  if (firstConfirmation) {
    await queueTemplate(bookingId, "booking_confirmed");
    await scheduleReminders(bookingId, b.startsAt);
  }
}
