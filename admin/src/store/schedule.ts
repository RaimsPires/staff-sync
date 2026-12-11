import { create } from "zustand";
import { background, fieldEdits, rowEdits, together, type Pending } from "@/store/optimistic";
import { useSyncError } from "@/store/sync-error";
import type { OpenIntervention, Shift } from "@/features/schedules/model";

/** Persistence behind the store, installed once the user is signed in (see `services/schedule`). */
export interface ScheduleRemote {
  createShifts: (rows: Omit<Shift, "id">[], publish: boolean) => Promise<void>;
  updateShift: (id: string, patch: Partial<Shift>, current: Shift) => Promise<void>;
  removeShift: (id: string) => Promise<void>;
  scheduleIntervention: (interventionId: string, shift: Omit<Shift, "id">) => Promise<void>;
  /** Publish every draft; resolves with false when the server refused over conflicts (the conflicts dialog is open then). */
  publish: (notify: boolean) => Promise<boolean>;
  reload: () => Promise<void>;
}
export const scheduleRemote: { current: ScheduleRemote | null } = { current: null };

/** Send a change to the server; when it refuses, say why and undo only `edit` (see `store/optimistic`). */
function sync(send: (r: ScheduleRemote) => Promise<void>, edit: Pending) {
  const remote = scheduleRemote.current;
  background(remote ? send(remote) : undefined, edit);
}

interface ScheduleState {
  shifts: Shift[];
  interventions: OpenIntervention[];
  /** Shifts changed since the last publish. */
  dirty: Record<string, true>;
  /** Shifts deleted since the last publish. */
  deleted: number;
  nextId: number;
  addShift: (shift: Omit<Shift, "id">) => string;
  addMany: (shifts: Omit<Shift, "id">[], markDirty: boolean) => string[];
  updateShift: (id: string, patch: Partial<Shift>) => void;
  removeShift: (id: string) => void;
  scheduleIntervention: (interventionId: string, shift: Omit<Shift, "id">) => string;
  /** Publish the changes; resolves with whether the server accepted. "Unpublished" is cleared only then. */
  publish: (notify: boolean) => Promise<boolean>;
}

export const useSchedule = create<ScheduleState>((set, get) => ({
  shifts: [],
  interventions: [],
  dirty: {},
  deleted: 0,
  nextId: 1000,
  addShift: (shift) => get().addMany([shift], true)[0],
  addMany: (list, markDirty) => {
    const start = get().nextId;
    const added = list.map((x, i) => ({ ...x, id: `n${start + i}` }));
    const ids = added.map((x) => x.id);
    const marks = [shiftEdits.mark(ids), dirtyEdits.mark(markDirty ? ids : [])];
    set((s) => ({
      shifts: [...s.shifts, ...added],
      nextId: start + list.length,
      dirty: markDirty ? { ...s.dirty, ...Object.fromEntries(added.map((x) => [x.id, true as const])) } : s.dirty,
    }));
    sync((r) => r.createShifts(list, !markDirty), together(...marks));
    return ids;
  },
  updateShift: (id, patch) => {
    const current = get().shifts.find((x) => x.id === id);
    const marks = [shiftEdits.mark([id]), dirtyEdits.mark([id])];
    set((s) => ({ shifts: s.shifts.map((x) => (x.id === id ? { ...x, ...patch } : x)), dirty: { ...s.dirty, [id]: true } }));
    const edit = together(...marks);
    if (current) sync((r) => r.updateShift(id, patch, current), edit);
    else edit.settle(true);
  },
  removeShift: (id) => {
    const counted = !get().dirty[id];
    // After the row comes back, its deletion no longer counts as an unpublished change.
    const uncount = (): Pending => ({
      settle: (ok) => {
        if (!ok && counted && get().shifts.some((x) => x.id === id)) set((s) => ({ deleted: Math.max(0, s.deleted - 1) }));
      },
    });
    const marks = [shiftEdits.mark([id]), dirtyEdits.mark([id]), uncount];
    set((s) => {
      const { [id]: wasDirty, ...dirty } = s.dirty;
      return { shifts: s.shifts.filter((x) => x.id !== id), dirty, deleted: wasDirty ? s.deleted : s.deleted + 1 };
    });
    sync((r) => r.removeShift(id), together(...marks));
  },
  scheduleIntervention: (interventionId, shift) => {
    // With a server the intervention is the schedule itself: update it instead of adding a second one.
    if (scheduleRemote.current) {
      const id = `n${get().nextId}`;
      const marks = [shiftEdits.mark([id]), interventionEdits.mark([interventionId])];
      set((s) => ({ shifts: [...s.shifts, { ...shift, id }], nextId: s.nextId + 1, interventions: s.interventions.filter((i) => i.id !== interventionId) }));
      sync((r) => r.scheduleIntervention(interventionId, shift), together(...marks));
      return id;
    }
    const id = get().addShift(shift);
    set((s) => ({ interventions: s.interventions.filter((i) => i.id !== interventionId) }));
    return id;
  },
  publish: async (notify) => {
    const remote = scheduleRemote.current;
    let ok = true;
    if (remote) {
      try {
        ok = await remote.publish(notify);
      } catch (e) {
        // Nothing was changed before the answer, so there is nothing to undo: "Unpublished" stays as it was.
        useSyncError.getState().report(e instanceof Error ? e.message : "Couldn’t save the change");
        return false;
      }
    }
    if (ok) set({ dirty: {}, deleted: 0 });
    return ok;
  },
}));

const shiftEdits = rowEdits(() => useSchedule.getState().shifts, (shifts) => useSchedule.setState({ shifts }));
const interventionEdits = rowEdits(() => useSchedule.getState().interventions, (interventions) => useSchedule.setState({ interventions }));
const dirtyEdits = fieldEdits(() => useSchedule.getState().dirty, (dirty) => useSchedule.setState({ dirty }));
