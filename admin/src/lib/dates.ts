// Calendar dates as ISO strings (`YYYY-MM-DD`), always in a site's time zone.
// Kept free of imports so `node --experimental-strip-types` can load it for scripts/dates.test.mjs.

/** How many days of attendance the admin keeps loaded: today and the 30 days before it. */
export const HISTORY_DAYS = 31;

const DAY_MS = 86_400_000;

const isoFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * `YYYY-MM-DD` of an instant in a time zone. Built from the formatter's year/month/day parts rather than a locale's
 * whole output, so the shape never depends on how a locale happens to write dates.
 */
export function isoOfInstant(instant: string | Date, tz: string): string {
  let fmt = isoFormats.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", calendar: "gregory", numberingSystem: "latn" });
    isoFormats.set(tz, fmt);
  }
  const parts = fmt.formatToParts(new Date(instant));
  const part = (type: "year" | "month" | "day") => Number(parts.find((p) => p.type === type)?.value);
  return `${String(part("year")).padStart(4, "0")}-${String(part("month")).padStart(2, "0")}-${String(part("day")).padStart(2, "0")}`;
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

/** The history dates (inclusive) for a site whose today is `today`: the HISTORY_DAYS − 1 days before it. */
export function historyWindow(today: string): [string, string] {
  return [addDaysIso(today, -(HISTORY_DAYS - 1)), addDaysIso(today, -1)];
}

/**
 * Dates to request history for, whatever zones the sites are in: every zone's today lies within a day of UTC's,
 * so one day of margin on each side covers each site's `historyWindow`. Needs no zone, so it works before the org loads.
 */
export function historySpan(now: Date = new Date()): { from: string; to: string } {
  const utc = todayIso("UTC", now);
  return { from: addDaysIso(utc, -HISTORY_DAYS), to: addDaysIso(utc, 1) };
}

/** Today in each of these zones. */
export function zoneDays(zones: Iterable<string>, now: Date = new Date()): Map<string, string> {
  return new Map([...new Set(zones)].map((z) => [z, todayIso(z, now)]));
}

/** Whether a zone known in both readings passed midnight between them (a zone that only appeared is not a new day). */
export function dayRolled(before: Map<string, string>, after: Map<string, string>): boolean {
  return [...after].some(([zone, day]) => before.has(zone) && before.get(zone) !== day);
}

/** A date formatted for display; the date never shifts with the browser's zone. */
export function labelOfIso(iso: string, locale: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }): string {
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
}

/** Day of the week of a date, Monday first: 0 = Monday … 6 = Sunday. */
export function weekdayOfIso(iso: string): number {
  return (new Date(utcOf(iso)).getUTCDay() + 6) % 7;
}

/** The Monday of the week a date falls in (the date itself on a Monday). */
export function mondayOf(iso: string): string {
  return addDaysIso(iso, -weekdayOfIso(iso));
}

/** The most recent date before `today` that falls on `weekday` (0 = Monday): a week back when today is one. */
export function lastWeekdayBefore(today: string, weekday: number): string {
  return addDaysIso(today, -(((weekdayOfIso(today) - weekday + 7) % 7) || 7));
}

/** One month of a date picker: its `YYYY-MM`, the blank cells before its first date (Monday-first), and its dates. */
export interface PickerMonth {
  month: string;
  lead: number;
  days: string[];
}

/** The dates of the HISTORY_DAYS window ending on `today` (oldest first), grouped by month. */
export function pickerMonths(today: string): PickerMonth[] {
  const months: PickerMonth[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) {
    const iso = addDaysIso(today, -i);
    const month = iso.slice(0, 7);
    const last = months[months.length - 1];
    if (last?.month === month) last.days.push(iso);
    else months.push({ month, lead: weekdayOfIso(iso), days: [iso] });
  }
  return months;
}

/** Every date of the month a date falls in (`YYYY-MM-DD`, first to last). */
export function monthDaysIso(iso: string): string[] {
  const first = `${iso.slice(0, 7)}-01`;
  const out: string[] = [];
  for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = addDaysIso(d, 1)) out.push(d);
  return out;
}

/** The names of the days of the week, Monday first (2024-01-01 was a Monday). */
export function weekdayLabels(locale: string, weekday: "narrow" | "short" | "long" = "short"): string[] {
  return Array.from({ length: 7 }, (_, i) => labelOfIso(addDaysIso("2024-01-01", i), locale, { weekday }));
}
