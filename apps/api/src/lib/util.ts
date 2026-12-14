import { parsePhoneNumberFromString } from "libphonenumber-js";

/** Normalize a US phone (or any intl number with +) to E.164. Returns null if invalid. */
export function toE164(raw: string, country: "US" = "US") {
  const p = parsePhoneNumberFromString(raw, country);
  return p?.isValid() ? p.number : null;
}

/** WhatsApp JID <-> E.164 */
export const jidToE164 = (jid: string) => "+" + jid.split("@")[0].split(":")[0];
export const e164ToNumber = (e164: string) => e164.replace(/\D/g, "");

export const money = (cents: number) => `$${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;

/** Fill {{var}} placeholders. Unknown vars are left blank. */
export const render = (tpl: string, vars: Record<string, string | number | undefined>) =>
  tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => String(vars[k] ?? ""));

/** Wall-clock time in a tenant timezone -> UTC Date. "2026-12-12", "10:30", "America/Chicago" */
export function zonedToUtc(date: string, time: string, timeZone: string) {
  const guess = new Date(`${date}T${time}:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(guess);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asIfUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  return new Date(guess.getTime() - (asIfUtc - guess.getTime()));
}

export function formatInZone(d: Date, timeZone: string, lang: string, opts: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(lang === "es" ? "es-MX" : "en-US", { timeZone, ...opts }).format(d);
}
