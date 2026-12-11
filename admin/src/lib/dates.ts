// Calendar dates as ISO strings (`YYYY-MM-DD`), always in a site's time zone.
// Kept free of imports so `node --experimental-strip-types` can load it for scripts/dates.test.mjs.

/** How many days of attendance the admin keeps loaded: today and the 30 days before it. */
export const HISTORY_DAYS = 31;

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` of an instant in a time zone. */
export function isoOfInstant(instant: string | Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instant));
}

/** Today's date in a time zone. */
export function todayIso(tz: string, now: Date = new Date()): string {
  return isoOfInstant(now, tz);
}

const utcOf = (iso: string): number => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

/** Calendar arithmetic on a date: no zone, no daylight-saving shifts. */
export function addDaysIso(iso: string, days: number): string {
  return new Date(utcOf(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Calendar days from `a` to `b` (positive when `b` is later). */
export function daysBetween(a: string, b: string): number {
  return Math.round((utcOf(b) - utcOf(a)) / DAY_MS);
}

/** A date formatted for display; the date never shifts with the browser's zone. */
export function labelOfIso(iso: string, locale: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }): string {
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
}
