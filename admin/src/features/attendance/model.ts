import { addDaysIso, HISTORY_DAYS } from "@/lib/dates";
import type { Org } from "@/lib/org";
import { parseTime } from "@/lib/time";
import type { AttendanceRecord, RecordStatus } from "@/types/domain";

export type Method = "app" | "proxy" | "qr" | "admin" | "";

/** Today's board rows numbered by employee like the history, so they sort and filter together. */
export const withDate = (r: AttendanceRecord): AttendanceRecord => ({ ...r, emp: r.emp || r.id });

/** The employee's own number, or "" when it is not known (callers leave the line out). */
export const employeeCode = (r: Pick<AttendanceRecord, "empNo">): string => r.empNo ?? "";

export const isFlagged = (r: AttendanceRecord): boolean => !!r.flag && !r.cleared;

/** Status used in tables and filters: confirmed fraud counts as flagged. */
export const statusOf = (r: AttendanceRecord): RecordStatus => (r.fraud ? "flagged" : r.status);

export function methodOf(r: AttendanceRecord): Method {
  if (r.method === "behalf") return "proxy";
  if (r.method === "qr") return "qr";
  return r.method;
}

export type RangeKey = "today" | "yesterday" | "7d" | "30d" | "custom";

export interface Filters {
  range: RangeKey;
  /** Custom range bounds (`YYYY-MM-DD`), kept inside the loaded window when read. */
  from: string;
  to: string;
  branch: string;
  site: string;
  employee: string;
  statuses: RecordStatus[];
  method: "all" | Exclude<Method, "">;
  flaggedOnly: boolean;
  offlineOnly: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  range: "today", from: "", to: "", branch: "all", site: "all", employee: "", statuses: [], method: "all",
  flaggedOnly: false, offlineOnly: false,
};

/** Preset ranges as day offsets from today: [first, last]. */
export const RANGE_OFFSETS: Record<Exclude<RangeKey, "custom">, [number, number]> = {
  today: [0, 0],
  yesterday: [-1, -1],
  "7d": [-6, 0],
  "30d": [-29, 0],
};

/** The oldest and newest dates the screens can show: the last HISTORY_DAYS days up to `today`. */
export const windowOf = (today: string): [string, string] => [addDaysIso(today, -(HISTORY_DAYS - 1)), today];

const clamp = (d: string, [lo, hi]: [string, string]) => (d < lo ? lo : d > hi ? hi : d);

/** The filter's dates (`YYYY-MM-DD`, inclusive) relative to `today`; a custom range is ordered and kept inside the window. */
export function rangeOf(f: Pick<Filters, "range" | "from" | "to">, today: string): [string, string] {
  if (f.range !== "custom") {
    const [a, b] = RANGE_OFFSETS[f.range];
    return [addDaysIso(today, a), addDaysIso(today, b)];
  }
  const win = windowOf(today);
  const a = clamp(f.from || today, win);
  const b = clamp(f.to || today, win);
  return a <= b ? [a, b] : [b, a];
}

export const activeFilterCount = (f: Filters): number =>
  (f.range !== "today" ? 1 : 0) + (f.branch !== "all" ? 1 : 0) + (f.site !== "all" ? 1 : 0) + (f.employee.trim() ? 1 : 0) +
  (f.statuses.length ? 1 : 0) + (f.method !== "all" ? 1 : 0) + (f.flaggedOnly ? 1 : 0) + (f.offlineOnly ? 1 : 0);

/** Today's date at a site, in its zone: ranges are read against it, so each site's "today" is its own. */
export type TodayOf = (siteId: string) => string;

/** Everything except the status filter, so status counts can show what each option would add. */
export function applyBaseFilters(records: AttendanceRecord[], f: Filters, accessibleSites: string[], org: Org, todayOf: TodayOf): AttendanceRecord[] {
  const q = f.employee.trim().toLowerCase();
  const ranges = new Map<string, [string, string]>();
  const rangeAt = (site: string): [string, string] => {
    let r = ranges.get(site);
    if (!r) ranges.set(site, (r = rangeOf(f, todayOf(site))));
    return r;
  };
  return records.filter(
    (r) =>
      accessibleSites.includes(r.site) &&
      r.date >= rangeAt(r.site)[0] && r.date <= rangeAt(r.site)[1] &&
      (f.branch === "all" || org.branchOfSite(r.site).id === f.branch) &&
      (f.site === "all" || r.site === f.site) &&
      (!q || r.name.toLowerCase().includes(q) || employeeCode(r).toLowerCase().includes(q)) &&
      (f.method === "all" || methodOf(r) === f.method) &&
      (!f.flaggedOnly || isFlagged(r)) &&
      (!f.offlineOnly || r.offline),
  );
}

export const applyFilters = (records: AttendanceRecord[], f: Filters, accessibleSites: string[], org: Org, todayOf: TodayOf): AttendanceRecord[] => {
  const base = applyBaseFilters(records, f, accessibleSites, org, todayOf);
  return f.statuses.length ? base.filter((r) => f.statuses.includes(statusOf(r))) : base;
};

export type SortKey = "date" | "employee" | "site" | "in" | "out" | "worked" | "status" | "edited";
export interface Sort {
  key: SortKey;
  dir: "asc" | "desc";
}

const workedMinutes = (r: AttendanceRecord): number => {
  const m = r.worked.match(/(\d+)h\s*(\d+)?/);
  return !r.worked ? -1 : m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : 0;
};
const timeKey = (t: string) => (t ? t : "99:99");

const sortValue = (org: Org): Record<SortKey, (r: AttendanceRecord) => string | number> => ({
  date: (r) => `${r.date} ${r.in || "00:00"}`,
  employee: (r) => r.name,
  site: (r) => org.siteById(r.site).name,
  in: (r) => timeKey(r.in),
  out: (r) => timeKey(r.out),
  worked: workedMinutes,
  status: statusOf,
  edited: (r) => r.edit?.at ?? "",
});

export function sortRecords(records: AttendanceRecord[], sort: Sort, org: Org): AttendanceRecord[] {
  const dir = sort.dir === "asc" ? 1 : -1;
  const value = sortValue(org)[sort.key];
  return [...records].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    return (x < y ? -1 : x > y ? 1 : 0) * dir || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || a.name.localeCompare(b.name);
  });
}

/** Parses "08:00–17:00" into [start, end] minutes. */
export const scheduleMinutes = (sched: string): [number, number] => {
  const [s, e] = sched.split("–");
  return [parseTime(s), parseTime(e)];
};
