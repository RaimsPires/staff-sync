import { create } from "zustand";

/** A problem the server found in the schedules waiting to be published (overlap, leave, holiday, not at the site). */
export interface PublishConflict {
  code: string;
  employee: string;
  startsAt: string;
  detail: string;
}

interface Pending {
  ids: string[];
  notify: boolean;
  conflicts: PublishConflict[];
}

/** Set when the server refused a publish because of conflicts; the dialog lets the person publish anyway or cancel. */
export const usePublishConflicts = create<{ pending: Pending | null; ask: (p: Pending) => void; clear: () => void }>()((set) => ({
  pending: null,
  ask: (pending) => set({ pending }),
  clear: () => set({ pending: null }),
}));
