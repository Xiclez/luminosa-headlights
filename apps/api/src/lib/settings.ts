import type { Tenant } from "./db.ts";

export type TenantSettings = {
  depositCents: number;
  slots: string[];          // "HH:mm" start times, tenant-local
  closedWeekdays: number[]; // 0 = Sunday
  bookingWindowDays: number;
  holdMinutes: number;      // how long an unpaid booking blocks its slot
  codePrefix: string;
  cities: string[];
  reviewUrl?: string;
  /** Legacy: per-weekday start times ("0" = Sunday). Superseded by `hours`. */
  schedule?: Record<string, string[]>;
  /**
   * Working hours per weekday ("0" = Sunday) as one or more shifts, e.g. a straight day
   * [["09:00","19:30"]] or a split day [["09:00","13:00"],["15:00","19:00"]]. [] = closed.
   * Appointment start times are generated from these every `slotMinutes`.
   */
  hours?: Record<string, [string, string][]>;
  slotMinutes: number; // spacing between appointment starts (≈ job length incl. driving)
};

export const DEFAULT_SETTINGS: TenantSettings = {
  depositCents: 2500,
  slots: ["09:00", "10:30", "12:00", "13:30", "15:00", "16:30", "18:00"],
  closedWeekdays: [0],
  bookingWindowDays: 21,
  holdMinutes: 20,
  codePrefix: "LUM",
  cities: ["Midland", "Odessa", "West Odessa", "Big Spring", "Andrews"],
  slotMinutes: 90,
};

export const settingsOf = (t: Pick<Tenant, "settings">): TenantSettings => ({ ...DEFAULT_SETTINGS, ...(t.settings as object) });

export const toMin = (hm: string) => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };
export const toHm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Every start time that fits entirely inside one of the shifts. */
export function startsFromShifts(shifts: [string, string][], slotMinutes: number): string[] {
  const out: string[] = [];
  for (const [a, b] of shifts) for (let t = toMin(a); t + slotMinutes <= toMin(b); t += slotMinutes) out.push(toHm(t));
  return [...new Set(out)].sort();
}

/** Shifts for a weekday. Older tenants without `hours` get them derived from their start times. */
export function weeklyHours(s: TenantSettings, weekday: number): [string, string][] {
  const own = s.hours?.[String(weekday)];
  if (own) return own;
  const legacy = s.schedule?.[String(weekday)] ?? (s.closedWeekdays.includes(weekday) ? [] : s.slots);
  const merged: [number, number][] = [];
  for (const t of [...legacy].sort().map(toMin)) {
    const last = merged[merged.length - 1];
    if (last && t <= last[1]) last[1] = Math.max(last[1], t + s.slotMinutes);
    else merged.push([t, t + s.slotMinutes]);
  }
  return merged.map(([a, b]) => [toHm(a), toHm(b)]);
}

/** Regular (weekly) start times for a weekday, before exceptions. */
export const weeklySlots = (s: TenantSettings, weekday: number) => startsFromShifts(weeklyHours(s, weekday), s.slotMinutes);

type Block = { startDate: string; endDate: string; startTime: string | null; endTime: string | null };

/** Start times open on a tenant-local date after applying time-off blocks (an appointment can't overlap a block). */
export function openSlots(s: TenantSettings, date: string, blocks: Block[]): string[] {
  let times = weeklySlots(s, new Date(`${date}T12:00:00Z`).getUTCDay());
  for (const b of blocks) {
    if (date < b.startDate || date > b.endDate) continue;
    if (!b.startTime || !b.endTime) return [];
    const [bs, be] = [toMin(b.startTime), toMin(b.endTime)];
    times = times.filter((t) => toMin(t) + s.slotMinutes <= bs || toMin(t) >= be);
  }
  return times;
}

/** YYYY-MM-DD helpers for tenant-local calendar dates. */
export const todayIn = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
export const addDaysStr = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
};
