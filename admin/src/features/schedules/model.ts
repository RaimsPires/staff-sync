import { mondayOf, todayIso } from "@/lib/dates";
import type { JobTitle } from "@/types/employee";

/**
 * Day indexes count from a fixed Monday, day 0 (negative = earlier weeks): the Monday of the UTC week the app was
 * opened in. It is only an origin, fixed so the store's indexes stay valid; "today" is never read from it but from
 * the company's or a site's zone at use time (`todayIndex`, `useSiteToday`).
 */
export const BASE_ISO = mondayOf(todayIso("UTC"));
export const BASE_UTC = Date.parse(`${BASE_ISO}T00:00:00Z`);
const DAY_MS = 86_400_000;

export const dateOf = (d: number): Date => new Date(BASE_UTC + d * DAY_MS);
export const isoOf = (d: number): string => dateOf(d).toISOString().slice(0, 10);
export const indexOfIso = (iso: string): number => {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - BASE_UTC) / DAY_MS);
};
/** The day index of `today` (a `YYYY-MM-DD` in the company's or the site's zone). */
export const todayIndex = (today: string): number => indexOfIso(today);
/** 0 = Monday … 6 = Sunday for a day index. */
export const weekdayOf = (d: number): number => ((d % 7) + 7) % 7;
/** Monday of the week containing day index `d`. */
export const weekStartOf = (d: number): number => d - weekdayOf(d);

export type ShiftType = "rec" | "int";

export interface Shift {
  id: string;
  d: number;
  /** Assigned employee name; null while unassigned. */
  emp: string | null;
  site: string;
  /** Minutes since midnight. */
  s: number;
  e: number;
  type: ShiftType;
  title: string;
}

export interface OpenIntervention {
  id: string;
  title: string;
  site: string;
  d: number;
  s: number;
  e: number;
}

export interface Planned {
  name: string;
  title: JobTitle;
  site: string;
}

/** Public holidays by day index. Empty until the holiday calendar is loaded from the API; the server reports holiday conflicts when publishing. */
export const HOLIDAYS: Record<number, string> = {};

/** Approved leave by employee name: day indexes. Refreshed from the leave requests (see `syncPlannerCalendar`). */
export const LEAVE_DAYS: Record<string, number[]> = {};

/** Rebuild `LEAVE_DAYS` and `HOLIDAYS` from approved leave and the holiday calendar. The planner re-reads them when leave changes. */
export function syncPlannerCalendar(requests: { name: string; from: string; to: string; status: string }[], holidays: Record<string, string>): void {
  for (const k of Object.keys(LEAVE_DAYS)) delete LEAVE_DAYS[k];
  for (const k of Object.keys(HOLIDAYS)) delete HOLIDAYS[Number(k)];
  for (const r of requests) {
    if (r.status !== "approved") continue;
    for (let d = indexOfIso(r.from); d <= indexOfIso(r.to); d++) (LEAVE_DAYS[r.name] ??= []).push(d);
  }
  for (const [iso, name] of Object.entries(holidays)) HOLIDAYS[indexOfIso(iso)] = name;
}

/** Someone who can be planned: derived from the employees list. */
export const plannedFrom = (employees: { name: string; title: JobTitle; siteIds: string[]; status: string }[]): Planned[] =>
  employees.filter((e) => e.status !== "deactivated" && e.siteIds.length > 0).map((e) => ({ name: e.name, title: e.title, site: e.siteIds[0] }));

/** Saved groups of employees. The API has none yet. */
export const GROUPS: Record<string, string[]> = {};

/** Day-view timeline: 06:00–21:00 at 56px per hour. */
export const PX_PER_HOUR = 56;
export const DAY_START = 360;
export const DAY_END = 1260;
export const TRACK_WIDTH = ((DAY_END - DAY_START) / 60) * PX_PER_HOUR;

export type Conflict = { kind: "leave"; emp: string } | { kind: "overlap"; site: string; from: number; to: number };

/** Leave and double-booking conflicts for every assigned shift. */
export function findConflicts(shifts: Shift[]): Record<string, Conflict> {
  const out: Record<string, Conflict> = {};
  const byDay = new Map<string, Shift[]>();
  shifts.forEach((x) => { if (x.emp) { const k = `${x.emp}|${x.d}`; byDay.set(k, [...(byDay.get(k) ?? []), x]); } });
  for (const x of shifts) {
    if (!x.emp) continue;
    if ((LEAVE_DAYS[x.emp] ?? []).includes(x.d)) { out[x.id] = { kind: "leave", emp: x.emp.split(" ")[0] }; continue; }
    const other = byDay.get(`${x.emp}|${x.d}`)?.find((y) => y.id !== x.id && x.s < y.e && y.s < x.e);
    if (other) out[x.id] = { kind: "overlap", site: other.site, from: other.s, to: other.e };
  }
  return out;
}

export interface Filters {
  branch: string;
  site: string;
  emp: string;
  type: "all" | ShiftType;
}
export const DEFAULT_FILTERS: Filters = { branch: "all", site: "all", emp: "all", type: "all" };

