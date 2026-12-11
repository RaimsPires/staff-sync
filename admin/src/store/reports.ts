import { create } from "zustand";
import { background, rowEdits, type Pending } from "@/store/optimistic";
import type { ReportConfig, ReportSchedule, SavedReport } from "@/types/reports";

/** Persistence behind the store, installed once the user is signed in (see `services/reports`). */
export interface ReportsRemote {
  create: (name: string, cfg: ReportConfig, schedule: ReportSchedule | null) => Promise<string>;
  update: (id: string, cfg: ReportConfig, name: string, schedule: ReportSchedule | null) => Promise<void>;
  remove: (id: string) => Promise<void>;
  reload: () => Promise<void>;
}
export const reportsRemote: { current: ReportsRemote | null } = { current: null };

/** Run a server change in the background; when it fails, say why and undo only `edit` (see `store/optimistic`). */
function sync(send: (r: ReportsRemote) => Promise<unknown>, edit: Pending) {
  const remote = reportsRemote.current;
  background(remote ? send(remote) : undefined, edit);
}

interface ReportsState {
  saved: SavedReport[];
  /** Saves a new report; resolves with its id. */
  create: (name: string, cfg: ReportConfig, schedule?: ReportSchedule | null, delivery?: SavedReport["delivery"]) => Promise<string>;
  update: (id: string, cfg: ReportConfig, name: string) => void;
  setSchedule: (id: string, schedule: ReportSchedule | null, delivery: SavedReport["delivery"]) => void;
  remove: (id: string) => void;
}

export const useReports = create<ReportsState>((set, get) => ({
  saved: [],
  create: async (name, cfg, schedule = null, delivery = { kind: "never" }) => {
    const remote = reportsRemote.current;
    // The server's id; its reload after the create never fails it. When that reload did not bring the new report
    // (it failed: the load-error banner says so), list it from what was sent, so it does not look unsaved.
    const id = remote ? await remote.create(name, cfg, schedule) : `r${Date.now()}`;
    set((s) => (s.saved.some((r) => r.id === id) ? s : { saved: [...s.saved, { ...cfg, id, name, schedule, delivery }] }));
    return id;
  },
  update: (id, cfg, name) => {
    const current = get().saved.find((r) => r.id === id);
    const mark = savedEdits.mark([id]);
    set((s) => ({ saved: s.saved.map((r) => (r.id === id ? { ...r, ...cfg, name } : r)) }));
    sync((r) => r.update(id, cfg, name, current?.schedule ?? null), mark());
  },
  setSchedule: (id, schedule, delivery) => {
    const current = get().saved.find((r) => r.id === id);
    const mark = savedEdits.mark([id]);
    set((s) => ({ saved: s.saved.map((r) => (r.id === id ? { ...r, schedule, delivery } : r)) }));
    if (current) sync((r) => r.update(id, current, current.name, schedule), mark());
    else mark().settle(true);
  },
  remove: (id) => {
    const mark = savedEdits.mark([id]);
    set((s) => ({ saved: s.saved.filter((r) => r.id !== id) }));
    sync((r) => r.remove(id), mark());
  },
}));

const savedEdits = rowEdits(() => useReports.getState().saved, (saved) => useReports.setState({ saved }));
