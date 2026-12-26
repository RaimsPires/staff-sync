import { api } from "@/lib/api";
import { historySpan, historyWindow, isoOfInstant, todayIso } from "@/lib/dates";
import { zoneOfSite } from "@/lib/zones";
import { useSettings } from "@/store/settings";
import { formatDuration, parseTime } from "@/lib/time";
import { ifMatch, reloadOnConflict, rememberVersion } from "@/lib/versions";
import { fetchAllAlerts } from "@/services/alerts";
import { employeeNoOf, employeeUuidOf } from "@/services/org";
import { useAuth } from "@/store/auth";
import { useData } from "@/store/data";
import { useEmployees } from "@/store/employees";
import { useLiveFeed } from "@/store/live-feed";
import { staleCheck, track } from "@/store/load-errors";
import { useSites } from "@/store/sites";
import type { AttendanceRecord, CheckMethod, FieldChange, HistoryEntry, JobKey, LatLng, RecordNote, RecordStatus } from "@/types/domain";
import type { JobTitle } from "@/types/employee";

interface ApiLiveRow {
  employee_id: string;
  name: string;
  shift_id: string | null;
  scheduled_start: string;
  scheduled_end: string;
  check_in_at: string | null;
  check_out_at: string | null;
  status: string;
  method: string | null;
  distance_m: number | null;
  flag_outcome?: string | null;
  flags: { reason: string; distance_m?: number | null }[];
  record_id: string | null;
  note: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
}

interface ApiLiveSite {
  site_id: string;
  rows: ApiLiveRow[];
}

/** What the API needs to act on a row; the screens know rows only by a small number. */
export interface RowRef {
  shiftId: string | null;
  recordId: string | null;
  employeeId: string;
  siteId: string;
  /** `YYYY-MM-DD` in the site's zone; today's board rows leave it out. */
  date?: string;
}

const numbers = new Map<string, number>();
const refs = new Map<number, RowRef>();
let next = 1;
/** Past days' records are numbered from 1000, the range the store treats as history. */
let nextHistory = 1000;

/** Stable small number for a row (screens key rows by number). `key` is the shift id (board) or the record id (history). */
function numberFor(ref: RowRef, key: string | null = ref.shiftId, history = false): number {
  const k = key ?? `rec:${ref.recordId}`;
  let n = numbers.get(k);
  if (n === undefined) {
    n = history ? nextHistory++ : next++;
    numbers.set(k, n);
  }
  refs.set(n, ref);
  return n;
}

const STATUS: Record<string, RecordStatus> = {
  on_time: "ontime", late: "late", early_leave: "early", overtime: "overtime", missing_checkout: "missing", absent: "absent",
  on_leave: "leave", holiday: "holiday", flagged: "flagged", not_arrived: "scheduled",
};
const METHOD: Record<string, CheckMethod> = { self: "app", qr: "qr", proxy: "behalf", manual: "admin", admin: "admin" };
const JOB: Partial<Record<JobTitle, JobKey>> = {
  electrician: "electrician", driver: "driver", cleaner: "cleaningAgent", forkliftOperator: "forkliftOperator", technician: "siteTechnician",
  loader: "dockAgent", inspector: "safetyInspector", machinist: "craneOperator", siteManager: "dockSupervisor",
};
export const jobKeyOf = (title: JobTitle | undefined): JobKey => (title && JOB[title]) || "siteTechnician";

/** Clock time ("08:05") of an instant in a site's time zone. */
export function clockIn(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(new Date(iso));
}

/** The instant for a clock time on a given local date (`YYYY-MM-DD`) in a time zone. */
export function instantOn(date: string, time: string, timeZone: string): string {
  const guess = new Date(`${date}T${time}:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(guess).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return new Date(guess.getTime() - (asUtc - guess.getTime())).toISOString();
}

/** The instant for a clock time on a site's local date (today unless `at` is given). */
export function instantFor(time: string, timeZone: string, at = new Date()): string {
  return instantOn(isoOfInstant(at, timeZone), time, timeZone);
}

/** "23 Oct 10:42": the form the record drawer shows for when something was signed off. */
export function approvalLabel(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(d);
  return `${day} ${clockIn(iso, timeZone)}`;
}

function toRecord(row: ApiLiveRow, siteId: string, tz: string): AttendanceRecord {
  const id = numberFor({ shiftId: row.shift_id, recordId: row.record_id, employeeId: row.employee_id, siteId });
  const no = employeeNoOf(row.employee_id);
  const title = no ? useEmployees.getState().employees.find((e) => e.id === no)?.title : undefined;
  const inAt = row.check_in_at ? clockIn(row.check_in_at, tz) : "";
  const outAt = row.check_out_at ? clockIn(row.check_out_at, tz) : "";
  const flag = row.flags[0];
  const late = inAt && row.scheduled_start ? parseTime(inAt) - parseTime(row.scheduled_start) : 0;
  return {
    id, empNo: no, emp: numberFor({ shiftId: null, recordId: null, employeeId: row.employee_id, siteId }, `emp:${row.employee_id}`), name: row.name, job: jobKeyOf(title),
    site: siteId, sched: row.scheduled_start ? `${row.scheduled_start}–${row.scheduled_end}` : "—", kind: "recurring", in: inAt, out: outAt, date: todayIso(tz),
    worked: inAt ? (outAt ? formatDuration(inAt, outAt) : "0m") : "—", status: STATUS[row.status] ?? "scheduled", method: row.method ? (METHOD[row.method] ?? "app") : "",
    ...(flag ? { flag: flag.reason === "MOCK_LOCATION" ? ("mock" as const) : ("dist" as const), dist: `${Math.round(flag.distance_m ?? row.distance_m ?? 0)} m` } : {}),
    ...(row.flag_outcome === "approved" ? { cleared: true } : row.flag_outcome === "rejected" ? { fraud: true } : {}),
    ...(late > 0 ? { lateBy: late } : {}),
    ...(row.approved_by ? { approved: row.approved_by, approvedAt: approvalLabel(row.approved_at, tz) } : {}),
  };
}

export interface FlagNotice {
  name: string;
  distance: string;
  siteName: string;
}
const flagListeners = new Set<(n: FlagNotice) => void>();
/** Be told when a row becomes flagged between two reads. Returns the unsubscribe function. */
export function onFlagged(fn: (n: FlagNotice) => void): () => void {
  flagListeners.add(fn);
  return () => void flagListeners.delete(fn);
}

let loading: Promise<void> | null = null;
/** Staleness of the read behind today's board: true once the company or session it was read for has changed. */
let todayStale: (() => boolean) | null = null;
/** Whether the read in flight was started before a company switch or sign-out; a new call then starts its own. */
let loadingStale: () => boolean = () => true;

/** Replace today's records with the live board from the API and mark the rows that changed since the last read. */
export function loadToday(): Promise<void> {
  if (loading && !loadingStale()) return loading;
  const stale = (loadingStale = staleCheck());
  loading = (async () => {
    try {
      const sites = await api.get<ApiLiveSite[]>("/attendance/live");
      if (stale()) return;
      const prior = useData.getState().today;
      const before = new Map(prior.map((r) => [r.id, `${r.in}|${r.out}|${r.status}`]));
      const wasFlagged = new Set(prior.filter((r) => r.flag).map((r) => r.id));
      const siteNames = new Map(useSites.getState().sites.map((s) => [s.id, s.name]));
      const today = sites.flatMap((s) => s.rows.map((r) => toRecord(r, s.site_id, zoneOfSite(s.site_id))));
      const changed = today.filter((r) => before.has(r.id) && before.get(r.id) !== `${r.in}|${r.out}|${r.status}`).map((r) => r.id);
      useData.setState({ today });
      todayStale = stale;
      useLiveFeed.setState({ loadedAt: Date.now() });
      if (prior.length)
        for (const r of today)
          if (r.flag && !wasFlagged.has(r.id)) flagListeners.forEach((fn) => fn({ name: r.name, distance: r.dist ?? "?", siteName: siteNames.get(r.site) ?? "" }));
      if (changed.length) useLiveFeed.getState().markFresh(changed);
    } finally {
      // A stale read leaves `loading` alone: it may already hold the newer one.
      if (!stale()) loading = null;
    }
  })();
  return loading;
}

/** Check an employee in or out on their behalf (dashboard use needs a reason). */
export async function proxyCheck(id: number, kind: "in" | "out", input: { time: string; reason: string; note: string }): Promise<void> {
  const ref = refs.get(id);
  if (!ref) throw new Error("Unknown record");
  const tz = zoneOfSite(ref.siteId);
  await api.post(`/attendance/proxy/${kind === "in" ? "check-in" : "check-out"}`, {
    employee_id: ref.employeeId,
    site_id: ref.siteId,
    shift_id: ref.shiftId ?? undefined,
    client_event_id: crypto.randomUUID(),
    captured_at: instantFor(input.time, tz),
    accept_unscheduled: false,
    reason: [input.reason, input.note].filter(Boolean).join(": "),
  });
  await track("today", loadToday); // a failed re-read shows in the load-error banner, never as a failed (and retried) check-in
  useLiveFeed.getState().markFresh([id]);
}

/** Push a reminder to the phones of the people behind these rows. Resolves with how many were sent. */
export async function remindRecords(ids: number[], kind: "arrival" | "missing_checkout"): Promise<number> {
  const employeeIds = [...new Set(ids.map((id) => refs.get(id)?.employeeId).filter((x): x is string => !!x))];
  if (!employeeIds.length) return 0;
  return (await api.post<{ sent: number }>("/attendance/remind", { employee_ids: employeeIds, kind })).sent;
}

/** Mark the given not-yet-arrived rows absent. */
export async function markAbsent(ids: number[]): Promise<void> {
  const shiftIds = ids.map((id) => refs.get(id)?.shiftId).filter((x): x is string => !!x);
  if (!shiftIds.length) return;
  await api.post("/attendance/bulk", { action: "mark_absent", record_ids: [], shift_ids: shiftIds, reason: "Marked absent from the live board" });
  await track("today", loadToday);
}

// --- past days ----------------------------------------------------------------------------------------------

interface ApiRecord {
  id: string;
  date: string;
  employee_id: string;
  employee_name: string | null;
  site: { id: string; name: string };
  shift_id: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  check_in_at: string | null;
  check_out_at: string | null;
  status: string;
  late_by_minutes: number | null;
  method: string;
  proxy_by: string | null;
  flags: { reason: string; distance_m?: number | null }[];
  flag_outcome: string | null;
  employee_comment: string | null;
  admin_note: string | null;
  offline_synced: boolean;
  distance_m: number | null;
  worked_minutes: number | null;
  version: number;
  approved_by?: string | null;
  approved_at?: string | null;
}

function historyRecord(r: ApiRecord, tz: string): AttendanceRecord {
  const id = numberFor({ shiftId: r.shift_id, recordId: r.id, employeeId: r.employee_id, siteId: r.site.id, date: r.date.slice(0, 10) }, `rec:${r.id}`, true);
  const no = employeeNoOf(r.employee_id);
  const title = no ? useEmployees.getState().employees.find((e) => e.id === no)?.title : undefined;
  const inAt = r.check_in_at ? clockIn(r.check_in_at, tz) : "";
  const outAt = r.check_out_at ? clockIn(r.check_out_at, tz) : "";
  const flag = r.flags[0];
  return {
    id, empNo: no, emp: numberFor({ shiftId: null, recordId: null, employeeId: r.employee_id, siteId: r.site.id }, `emp:${r.employee_id}`), name: r.employee_name ?? "—", job: jobKeyOf(title),
    site: r.site.id, sched: r.scheduled_start ? `${r.scheduled_start}–${r.scheduled_end}` : "—", kind: "recurring", in: inAt, out: outAt, date: r.date.slice(0, 10),
    worked: r.worked_minutes ? `${Math.floor(r.worked_minutes / 60)}h ${String(r.worked_minutes % 60).padStart(2, "0")}m` : "—",
    status: STATUS[r.status] ?? "ontime", method: METHOD[r.method] ?? "app", offline: r.offline_synced || undefined, proxyBy: r.proxy_by ?? undefined,
    ...(flag ? { flag: flag.reason === "MOCK_LOCATION" ? ("mock" as const) : ("dist" as const), dist: `${Math.round(flag.distance_m ?? r.distance_m ?? 0)} m` } : {}),
    ...(r.flag_outcome === "approved" ? { cleared: true } : r.flag_outcome === "rejected" ? { fraud: true } : {}),
    ...(r.late_by_minutes ? { lateBy: r.late_by_minutes } : {}),
    ...(r.approved_by ? { approved: r.approved_by, approvedAt: approvalLabel(r.approved_at, tz) } : {}),
  };
}

/** The last history read, kept so it can be re-read in the right zones once the sites (or the company zone) load. */
let lastHistory: { items: ApiRecord[]; stale: () => boolean } | null = null;

/** Turn the last history read into rows: each site's `historyWindow` in its own zone, times in that zone. */
function applyHistory(): void {
  if (!lastHistory) return;
  if (lastHistory.stale()) {
    lastHistory = null;
    return;
  }
  const now = new Date();
  const windows = new Map<string, [string, string]>();
  const windowOf = (siteId: string) => {
    let w = windows.get(siteId);
    if (!w) windows.set(siteId, (w = historyWindow(todayIso(zoneOfSite(siteId), now))));
    return w;
  };
  const kept = lastHistory.items.filter((r) => {
    const [lo, hi] = windowOf(r.site.id);
    const date = r.date.slice(0, 10);
    return date >= lo && date <= hi;
  });
  useData.setState({ history: kept.map((r) => historyRecord(r, zoneOfSite(r.site.id))) });
}

// The org (site zones) and the company settings load after the first history read: re-read it in the right zones.
const zoneKey = (sites: { id: string; timezone: string }[]) => sites.map((s) => `${s.id}=${s.timezone}`).join(";");
// Today's board is re-read too, on its own gate (it usually loads before the org, and before any history): its clock
// times and dates were taken in the fallback zone. Nothing happens once signed out: `signOut` clears `me` first, then
// bumps the generation, then clears the stores, so either check stops a late call.
const zonesChanged = () => {
  if (!useAuth.getState().me) return;
  applyHistory(); // drops a read from before a sign-out or company switch
  if (todayStale && !todayStale() && useData.getState().today.length) loadToday().catch(() => undefined); // a failure here is retried by the next poll or push
};
useSites.subscribe((s, prev) => s.sites !== prev.sites && zoneKey(s.sites) !== zoneKey(prev.sites) && zonesChanged());
useSettings.subscribe((s, prev) => s.values.tz !== prev.values.tz && zonesChanged());

/**
 * The days before today over a rolling window of HISTORY_DAYS days, each site's days in its own zone (today's rows
 * come from the live board). The request covers every zone's window without needing any zone (see `historySpan`),
 * so it is right even when it runs before the org has loaded.
 */
export async function loadHistory(): Promise<void> {
  const stale = staleCheck();
  const { from, to } = historySpan();
  const items: ApiRecord[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: ApiRecord[]; next_cursor: string | null } = await api.get("/attendance", { params: { from, to, limit: 200, ...(cursor ? { cursor } : {}) } });
    items.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  if (stale()) return;
  items.forEach((r) => rememberVersion("attendance", r.id, r.version));
  lastHistory = { items, stale };
  applyHistory();
}

// --- changes made from the attendance screens ---------------------------------------------------------------

const STATUS_OUT: Partial<Record<RecordStatus, string>> = {
  ontime: "on_time", late: "late", early: "early_leave", overtime: "overtime", missing: "missing_checkout", absent: "absent", leave: "on_leave", holiday: "holiday",
};

const need = (id: number): RowRef => {
  const ref = refs.get(id);
  if (!ref) throw new Error("Unknown record");
  return ref;
};
const zoneOf = zoneOfSite;
const dateOf = (ref: RowRef) => ref.date ?? todayIso(zoneOf(ref.siteId));
/** Plain re-read of today and history: rejects on failure. Used as the conflict retry, which must see a failed reload. */
const reload = () => Promise.all([loadToday(), loadHistory()]).then(() => undefined);
/**
 * Re-read after a write the server accepted. Never throws: a failed reload shows in the load-error banner, so the
 * write resolves as done instead of reporting an error that invites a duplicate retry.
 */
const refresh = () => Promise.all([track("today", loadToday), track("history", loadHistory)]).then(() => undefined);

/** Change a record's times or status. Rows with no record yet (not arrived) get one created. */
export async function editRecord(id: number, edit: { in?: string; out?: string; status?: RecordStatus; reason: string }): Promise<void> {
  const ref = need(id);
  const tz = zoneOf(ref.siteId);
  const date = dateOf(ref);
  const at = (t: string | undefined) => (t ? instantOn(date, t, tz) : undefined);
  const status = edit.status ? STATUS_OUT[edit.status] : undefined;
  if (ref.recordId) {
    const recordId = ref.recordId;
    await reloadOnConflict(() => api.patch(`/attendance/${recordId}`, { check_in_at: at(edit.in), check_out_at: at(edit.out), status, reason: edit.reason }, ifMatch("attendance", recordId)), reload);
  } else {
    if (!edit.in) throw new Error("A check-in time is required");
    await api.post("/attendance", { employee_id: ref.employeeId, site_id: ref.siteId, check_in_at: at(edit.in), check_out_at: at(edit.out), status, reason: edit.reason });
  }
  await refresh();
}

/** Create a record by hand for an employee. */
export async function createRecord(input: { employeeNo: string; siteId: string; date: string; in: string; out?: string; status?: RecordStatus; reason: string; notes?: string }): Promise<void> {
  const tz = zoneOf(input.siteId);
  await api.post("/attendance", {
    employee_id: employeeUuidOf(input.employeeNo), site_id: input.siteId, check_in_at: input.in ? instantOn(input.date, input.in, tz) : instantOn(input.date, "00:00", tz),
    check_out_at: input.out ? instantOn(input.date, input.out, tz) : undefined, status: input.status ? STATUS_OUT[input.status] : undefined, reason: input.reason, notes: input.notes,
  });
  await refresh();
}

/** Approve records (bulk). Resolves to how many the server approved: rows without a record, or already approved, are not counted. */
export async function approveRecords(ids: number[], reason = "Approved from the attendance page"): Promise<number> {
  const recordIds = ids.map((id) => refs.get(id)?.recordId).filter((x): x is string => !!x);
  if (!recordIds.length) return 0;
  const { processed } = await api.post<{ processed: number }>("/attendance/bulk", { action: "approve", record_ids: recordIds, shift_ids: [], reason });
  await refresh();
  return processed ?? 0;
}

/** Mark records absent: by record where one exists, otherwise by shift. */
export async function markRecordsAbsent(ids: number[], reason = "Marked absent from the attendance page"): Promise<void> {
  const rows = ids.map((id) => refs.get(id)).filter((r): r is RowRef => !!r);
  const recordIds = rows.map((r) => r.recordId).filter((x): x is string => !!x);
  const shiftIds = rows.filter((r) => !r.recordId).map((r) => r.shiftId).filter((x): x is string => !!x);
  if (!recordIds.length && !shiftIds.length) return;
  await api.post("/attendance/bulk", { action: "mark_absent", record_ids: recordIds, shift_ids: shiftIds, reason });
  await refresh();
}

/** Decide on the alert raised for a flagged record. */
export async function reviewFlag(id: number, outcome: "approved" | "rejected", reason: string): Promise<void> {
  const ref = need(id);
  if (!ref.recordId) throw new Error("This row has no check-in to review");
  // A check-in flagged only as unscheduled is filed under its own tab.
  type Flagged = { id: string; record_id: string | null; status: string };
  const items = (await Promise.all(["flagged", "unscheduled"].map((tab) => fetchAllAlerts<Flagged>(tab)))).flat();
  const alert = items.find((a) => a.record_id === ref.recordId);
  if (!alert) throw new Error("No open alert for this record");
  await api.post(`/alerts/${alert.id}/${outcome === "approved" ? "approve" : "reject"}`, { reason });
  await refresh();
}

export async function addRecordNote(id: number, body: string): Promise<void> {
  const ref = need(id);
  if (!ref.recordId) throw new Error("This row has no record to annotate");
  await api.post(`/attendance/${ref.recordId}/notes`, { body });
}

interface ApiEdit {
  at: string;
  by_name?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: string | null;
  approval?: boolean;
}
interface ApiRecordDetail {
  record: ApiRecord & { in_accuracy_m?: number | null };
  in_point: { lat: number; lng: number } | null;
  out_point: { lat: number; lng: number } | null;
  history: ApiEdit[];
  notes: { id: string; author: string; body: string; created_at: string }[];
  selfie_urls: string[];
}

/** What the server keeps about one record beyond its row: notes, edit history, the check-in and check-out points. */
export interface RecordDetail {
  notes: RecordNote[];
  history: HistoryEntry[];
  inPoint: LatLng | null;
  outPoint: LatLng | null;
  /** Signed links to the check-in and check-out selfies. */
  selfies: string[];
  /** GPS accuracy at check-in, in metres. */
  accuracy: number | null;
  /** Distance from the site at check-in, in metres. */
  distance: number | null;
}

const EDIT_FIELDS: Record<string, FieldChange["field"]> = { check_in_at: "checkIn", check_out_at: "checkOut", status: "status" };

/** The record's detail from the server; null for a row that has no record yet (nobody checked in). */
export async function loadRecordDetail(id: number): Promise<RecordDetail | null> {
  const ref = refs.get(id);
  if (!ref?.recordId) return null;
  const data = await api.get<ApiRecordDetail>(`/attendance/${ref.recordId}`);
  const tz = zoneOfSite(ref.siteId);
  const value = (field: FieldChange["field"], v: unknown): string => {
    if (v === null || v === undefined || v === "") return "—";
    if (field === "status") return STATUS[String(v)] ?? String(v);
    return clockIn(String(v), tz);
  };
  const history = data.history
    .filter((h) => !h.approval)
    .map((h): HistoryEntry => ({
      by: h.by_name ?? "—",
      at: approvalLabel(h.at, tz),
      reason: h.reason ?? "",
      changes: Object.keys(h.after ?? {})
        .filter((k) => EDIT_FIELDS[k])
        .map((k) => ({ field: EDIT_FIELDS[k], from: value(EDIT_FIELDS[k], h.before?.[k]), to: value(EDIT_FIELDS[k], h.after?.[k]) }))
        .filter((c) => c.from !== c.to),
    }));
  return {
    notes: data.notes.map((n) => ({ by: n.author, at: approvalLabel(n.created_at, tz), text: n.body })),
    history,
    inPoint: data.in_point ? [data.in_point.lat, data.in_point.lng] : null,
    outPoint: data.out_point ? [data.out_point.lat, data.out_point.lng] : null,
    selfies: data.selfie_urls ?? [],
    accuracy: data.record.in_accuracy_m ?? null,
    distance: data.record.distance_m,
  };
}

export async function deleteRecord(id: number, reason: string): Promise<void> {
  const ref = need(id);
  if (!ref.recordId) throw new Error("This row has no record to delete");
  await api.delete(`/attendance/${ref.recordId}`, { data: { reason } });
  await refresh();
}

// --- dashboard overview ---------------------------------------------------------------------------------------

interface ApiOverview {
  empty: boolean;
  kpis: { expected: number; present: number; yesterday: { expected: number; present: number } };
  trend: { date: string; expected: number; present: number; rate: number | null }[];
  needs_attention: Record<string, number>;
}

export interface Overview {
  /** Days with attendance data, oldest first; `rate` is a percentage. */
  trend: { date: string; rate: number }[];
  average: number;
  /** Change of the second half of the window against the first, in points. */
  delta: number;
  yesterday: { expected: number; present: number };
}

export async function loadOverview(days: number): Promise<Overview> {
  const o = await api.get<ApiOverview>("/dashboard/overview", { params: { days } });
  const trend = o.trend.filter((p) => p.rate !== null).map((p) => ({ date: p.date, rate: (p.rate as number) * 100 }));
  const mean = (xs: { rate: number }[]) => (xs.length ? xs.reduce((a, b) => a + b.rate, 0) / xs.length : 0);
  const half = Math.floor(trend.length / 2);
  return { trend, average: mean(trend), delta: half >= 1 ? mean(trend.slice(trend.length - half)) - mean(trend.slice(0, half)) : 0, yesterday: o.kpis.yesterday };
}
