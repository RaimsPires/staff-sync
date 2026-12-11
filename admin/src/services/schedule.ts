import { api, ApiError } from "@/lib/api";
import { isoOfInstant } from "@/lib/dates";
import { formatTime, parseTime } from "@/lib/time";
import { instantOn } from "@/services/attendance";
import { employeeNameByUuid, employeeUuidByName } from "@/services/org";
import { usePublishConflicts, type PublishConflict } from "@/store/publish-conflicts";
import { staleCheck } from "@/store/load-errors";
import { scheduleRemote, useSchedule } from "@/store/schedule";
import { useSyncError } from "@/store/sync-error";
import { useSites } from "@/store/sites";
import { indexOfIso, isoOf, weekdayOf, type OpenIntervention, type Shift } from "@/features/schedules/model";

interface ApiShift {
  id: string;
  employee_id: string;
  employee_name: string | null;
  site_id: string;
  schedule_id: string;
  title: string | null;
  is_intervention: boolean;
  starts_at: string;
  ends_at: string;
  status: string;
}

interface ApiSchedule {
  id: string;
  type: "recurring" | "intervention";
  site_id: string;
  title: string;
  start_time: string;
  end_time: string;
  valid_from: string;
  status: string;
  employee_ids: string[];
}

/** What the server knows about a planner shift beyond what the planner shows. */
interface ShiftMeta {
  scheduleId: string;
  draft: boolean;
  /** Ends on a later day than it starts; the planner shows it cut at midnight. */
  overnight: boolean;
  durationMs: number;
}
const meta = new Map<string, ShiftMeta>();

const zoneOf = (siteId: string) => useSites.getState().sites.find((s) => s.id === siteId)?.timezone ?? "UTC";
const localDate = (iso: string, tz: string) => isoOfInstant(iso, tz);
const localMinutes = (iso: string, tz: string) => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(new Date(iso)).split(":").map(Number);
  return (h % 24) * 60 + m;
};
const hhmm = (minutes: number) => formatTime(minutes);

function toShift(a: ApiShift, names: Map<string, string>): Shift {
  const tz = zoneOf(a.site_id);
  const startDate = localDate(a.starts_at, tz);
  const overnight = localDate(a.ends_at, tz) !== startDate;
  meta.set(a.id, { scheduleId: a.schedule_id, draft: a.status === "draft", overnight, durationMs: Date.parse(a.ends_at) - Date.parse(a.starts_at) });
  return {
    id: a.id, d: indexOfIso(startDate), emp: a.employee_name ?? names.get(a.employee_id) ?? null, site: a.site_id, s: localMinutes(a.starts_at, tz),
    e: overnight ? 1439 : localMinutes(a.ends_at, tz), type: a.is_intervention ? "int" : "rec", title: a.title && a.is_intervention ? a.title : "",
  };
}

interface ApiConflict {
  code: string;
  employee_id: string;
  starts_at: string;
  detail: string;
}

/**
 * Publish schedules. Without `confirm` the server refuses when it finds conflicts; those are handed to the publish-conflicts
 * dialog (the person can publish anyway) instead of being published silently. Resolves with whether anything was published.
 */
export async function publishSchedules(ids: string[], notify: boolean, confirm: boolean): Promise<boolean> {
  try {
    await api.post("/schedules/publish", { schedule_ids: ids, notify, confirm_conflicts: confirm });
    return true;
  } catch (e) {
    const list = e instanceof ApiError && e.code === "SCHEDULE_CONFLICTS" ? (e.extra.conflicts as ApiConflict[] | undefined) : undefined;
    if (!list) throw e;
    const conflicts: PublishConflict[] = list.map((c) => ({ code: c.code, employee: employeeNameByUuid(c.employee_id) ?? "", startsAt: c.starts_at, detail: c.detail }));
    usePublishConflicts.getState().ask({ ids, notify, conflicts });
    return false;
  }
}

/** Make sure the planner holds the days around `day` (a month on each side of a month view). Loads a new window when it does not. */
export async function ensureScheduleWindow(day: number): Promise<void> {
  if (day - 35 >= loaded.lo && day + 42 <= loaded.hi) return;
  loaded = { lo: day - 42, hi: day + 56 };
  await loadSchedule(plannerIdle());
}

/** How a publish that followed a successful save went. */
export interface PublishOutcome {
  /** False when held back over conflicts (the conflicts dialog is open), when it failed, or when none was asked for. */
  published: boolean;
  /** Set when the publish failed: why (may be empty when the error had no message). The save stays, as a draft. */
  publishError?: string;
}

/** Publish after a save, through the conflicts gate. Never throws: the save before it stands either way. */
export async function publishAfterSave(ids: string[], notify: boolean): Promise<PublishOutcome> {
  try {
    return { published: await publishSchedules(ids, notify, false) };
  } catch (e) {
    return { published: false, publishError: e instanceof Error ? e.message : "" };
  }
}

/** The person chose "Publish anyway" in the conflicts dialog. The planner reload after it never fails the publish. */
export async function publishDespiteConflicts(): Promise<void> {
  const pending = usePublishConflicts.getState().pending;
  if (!pending) return;
  usePublishConflicts.getState().clear();
  await plannerWrite(() => publishSchedules(pending.ids, pending.notify, true));
}

/** Days (counted from this week's Monday, like the planner's day index) the planner currently holds. */
let loaded = { lo: -42, hi: 56 };

/**
 * Read the planner window (six weeks back, eight weeks ahead unless moved) and the interventions still waiting for someone.
 * `shouldApply`, checked once the answer is in, can discard it (the reload after a planner write uses it; see `plannerWrite`).
 */
export async function loadSchedule(shouldApply?: () => boolean): Promise<void> {
  const stale = staleCheck();
  const from = `${isoOf(loaded.lo)}T00:00:00Z`;
  const to = `${isoOf(loaded.hi)}T00:00:00Z`;
  const [shifts, schedules] = await Promise.all([
    api.get<ApiShift[]>("/shifts", { params: { from, to } }),
    api.get<ApiSchedule[]>("/schedules", { params: { type: "intervention" } }),
  ]);
  if (stale() || (shouldApply && !shouldApply())) return;
  meta.clear();
  const names = new Map<string, string>();
  const mapped = shifts.map((x) => toShift(x, names));
  const dirty = Object.fromEntries(mapped.filter((x) => meta.get(x.id)?.draft).map((x) => [x.id, true as const]));
  const interventions: OpenIntervention[] = schedules
    .filter((s) => s.employee_ids.length === 0)
    .map((s) => ({ id: s.id, title: s.title, site: s.site_id, d: indexOfIso(s.valid_from), s: parseTime(s.start_time), e: parseTime(s.end_time) }));
  useSchedule.setState({ shifts: mapped, dirty, interventions, deleted: 0 });
}

const need = (name: string): string => {
  const id = employeeUuidByName(name);
  if (!id) throw new Error(`Unknown employee ${name}`);
  return id;
};

/** A one-off schedule for a single planner row. Recurring one-offs are real shifts; interventions are flagged as such. */
function oneOffBody(row: Omit<Shift, "id">) {
  const date = isoOf(row.d);
  return {
    type: row.type === "int" ? "intervention" : "recurring",
    site_id: row.site,
    title: row.title || (row.type === "int" ? "Intervention" : "Shift"),
    days_of_week: [weekdayOf(row.d)],
    start_time: hhmm(row.s),
    end_time: hhmm(row.e),
    crosses_midnight: row.e <= row.s,
    valid_from: date,
    valid_to: date,
    employee_ids: row.emp ? [need(row.emp)] : [],
  };
}

export interface ScheduleForm {
  kind: "rec" | "int";
  title: string;
  site: string;
  employees: string[];
  days: number[];
  start: string;
  end: string;
  crossesMidnight: boolean;
  breakMin: number;
  graceMin: number;
  earlyMin: number;
  startDate: string;
  endDate: string | null;
  rotation: { weeksA: number; weeksB: number; bStart: string; bEnd: string } | null;
  date: string;
  instructions: string;
  priority: "low" | "normal" | "high";
}

/**
 * Create a schedule from the "New schedule" form and, when asked, publish it. Rejects only when the create failed. Once
 * created it resolves, with the number of planner shifts it produced and the publish outcome: a publish refused over
 * conflicts leaves a draft and opens the conflicts dialog; a failed one leaves a draft and says why (`publishError`).
 * A failed planner reload afterwards is reported on its own (see `plannerWrite`), never as a failed create.
 */
export async function createSchedule(f: ScheduleForm, publish: boolean, notify: boolean): Promise<{ count: number } & PublishOutcome> {
  const rec = f.kind === "rec";
  const body = {
    type: rec ? "recurring" : "intervention",
    site_id: f.site,
    title: f.title,
    days_of_week: rec ? f.days : [],
    start_time: f.start,
    end_time: f.end,
    crosses_midnight: rec && f.crossesMidnight,
    break_min: f.breakMin,
    grace_min: f.graceMin,
    early_leave_tol_min: f.earlyMin,
    valid_from: rec ? f.startDate : f.date,
    valid_to: rec ? f.endDate : f.date,
    rotation: rec && f.rotation
      ? { pattern: [{ weeks: f.rotation.weeksA, start: f.start, end: f.end, crosses_midnight: f.crossesMidnight }, { weeks: f.rotation.weeksB, start: f.rotation.bStart, end: f.rotation.bEnd, crosses_midnight: parseTime(f.rotation.bEnd) <= parseTime(f.rotation.bStart) }] }
      : null,
    instructions: f.instructions || null,
    priority: rec ? null : f.priority,
    employee_ids: f.employees.map(need),
  };
  const { id, outcome } = await plannerWrite(async () => {
    const created = await api.post<{ id: string }>("/schedules", body);
    const result: PublishOutcome = publish ? await publishAfterSave([created.id], notify) : { published: false };
    return { id: created.id, outcome: result };
  });
  return { count: useSchedule.getState().shifts.filter((x) => meta.get(x.id)?.scheduleId === id).length, ...outcome };
}

/** Copy last week's shifts onto this one. Resolves with how many were added; the planner reload after it never fails it. */
export async function copyWeek(fromDay: number, toDay: number, siteId?: string): Promise<number> {
  const out = await plannerWrite(() => api.post<{ copied: number }>("/schedules/copy-week", { from_week: isoOf(fromDay), to_week: isoOf(toDay), site_id: siteId ?? null }));
  return out.copied;
}

/** Planner writes sent from the store that the server has not answered yet. */
let inFlight = 0;
/** Planner writes started so far; tells an idle reload whether a write began while it was fetching. */
let started = 0;

/**
 * A `shouldApply` for a reload that is not tied to a write (browsing, the tab coming back): true only when no planner
 * write was waiting when it was taken and none has started since, so the reload cannot drop a write's optimistic rows.
 * A write in flight reloads on its own once the server answers.
 */
export function plannerIdle(): () => boolean {
  const at = started;
  const idle = inFlight === 0;
  return () => idle && inFlight === 0 && started === at;
}

/**
 * Send one planner write, then reload the planner once no write is left waiting. A reload replaces every row, so one
 * that ran while another write was out would drop that write's optimistic rows. For the same reason a reload is thrown
 * away when a write started while it was fetching: that write reloads in its turn.
 *
 * The reload also runs after a failure (nothing else is pending then): a write that failed half-way, with some rows
 * saved, then shows what the server kept, and the store's rollback stands aside for rows the reload replaced. The
 * failure is not held back for it, and a failed reload then stays quiet, since the write's own error is the one to show.
 */
async function plannerWrite<T>(send: () => Promise<T>): Promise<T> {
  inFlight++;
  started++;
  let ok = false;
  try {
    const out = await send();
    ok = true;
    return out;
  } finally {
    inFlight--;
    if (inFlight === 0) {
      const at = started;
      const reload = loadSchedule(() => inFlight === 0 && started === at).catch((e: unknown) => {
        if (ok) useSyncError.getState().report(e instanceof Error ? e.message : "Couldn’t refresh the schedule");
      });
      if (ok) await reload;
    }
  }
}

export function installScheduleRemote(): void {
  scheduleRemote.current = {
    createShifts: (rows, publish) =>
      plannerWrite(async () => {
        const ids: string[] = [];
        for (const row of rows) ids.push((await api.post<{ id: string }>("/schedules", oneOffBody(row))).id);
        if (publish && ids.length) await publishSchedules(ids, true, false);
      }),

    async updateShift(id, patch, current) {
      const m = meta.get(id);
      if (!m) return; // a row that has not been saved yet; the reload after its creation replaces it
      const next = { ...current, ...patch };
      if (!next.emp) throw new Error("A shift needs an employee");
      const tz = zoneOf(next.site);
      const startsAt = instantOn(isoOf(next.d), hhmm(next.s), tz);
      const endsAt = m.overnight ? new Date(Date.parse(startsAt) + m.durationMs).toISOString() : instantOn(isoOf(next.d), hhmm(next.e), tz);
      const body = {
        starts_at: startsAt,
        ends_at: endsAt,
        employee_id: next.emp !== current.emp ? need(next.emp) : undefined,
        site_id: next.site !== current.site ? next.site : undefined,
        notify: !m.draft,
      };
      await plannerWrite(() => api.patch(`/shifts/${id}`, body));
    },

    async removeShift(id) {
      if (!meta.has(id)) return;
      await plannerWrite(() => api.delete(`/shifts/${id}`, { data: { reason: "Removed from the planner" } }));
    },

    scheduleIntervention: (interventionId, shift) =>
      plannerWrite(async () => {
        await api.patch(`/schedules/${interventionId}`, {
          site_id: shift.site,
          valid_from: isoOf(shift.d),
          start_time: hhmm(shift.s),
          end_time: hhmm(shift.e),
          employee_ids: shift.emp ? [need(shift.emp)] : [],
        });
      }),

    publish: (notify) =>
      plannerWrite(async () => {
        const ids = [...new Set([...meta.values()].filter((m) => m.draft).map((m) => m.scheduleId))];
        return ids.length > 0 && (await publishSchedules(ids, notify, false));
      }),

    reload: () => loadSchedule(),
  };
}
