import { create } from "zustand";
import type { AttendanceRecord } from "@/types/domain";

interface DataState {
  /** Today's records, from the live board. */
  today: AttendanceRecord[];
  /** Past days' records. */
  history: AttendanceRecord[];
  /** "Needs attention" items already handled in this session. */
  handled: Record<string, true>;
  updateRecord: (id: number, patch: Partial<AttendanceRecord>) => void;
  addRecord: (record: AttendanceRecord) => void;
  removeRecord: (id: number) => void;
  markHandled: (key: string) => void;
}

const patchIn = (list: AttendanceRecord[], id: number, patch: Partial<AttendanceRecord>) =>
  list.map((r) => (r.id === id ? { ...r, ...patch } : r));

/**
 * Attendance shared by all screens. Empty until the services layer loads it from the API.
 */
export const useData = create<DataState>((set) => ({
  today: [],
  history: [],
  handled: {},
  updateRecord: (id, patch) =>
    set((s) => (id >= 1000 ? { history: patchIn(s.history, id, patch) } : { today: patchIn(s.today, id, patch) })),
  addRecord: (record) => set((s) => ({ history: [record, ...s.history] })),
  removeRecord: (id) =>
    set((s) => ({ today: s.today.filter((r) => r.id !== id), history: s.history.filter((r) => r.id !== id) })),
  markHandled: (key) => set((s) => ({ handled: { ...s.handled, [key]: true } })),
}));
