import { create } from "zustand";
import { background, rowEdits } from "@/store/optimistic";
import type { Employee, EmployeeDraft, EmployeeStatus } from "@/types/employee";

/** Persistence behind the store; see `SitesRemote`. */
export interface EmployeesRemote {
  /** `badgePin` is the one-time kiosk PIN the server issues for someone without a smartphone. */
  create: (draft: EmployeeDraft) => Promise<{ employee: Employee; badgePin?: string }>;
  update: (id: string, draft: EmployeeDraft) => Promise<Employee>;
  setStatus: (id: string, status: EmployeeStatus) => Promise<void>;
  reload: () => Promise<void>;
}
export const employeesRemote: { current: EmployeesRemote | null } = { current: null };

interface EmployeesState {
  employees: Employee[];
  /** Creates or updates; resolves once saved (rejects with the server's message), with the one-time kiosk PIN if the server issued one. */
  upsert: (draft: EmployeeDraft, originalId?: string) => Promise<{ badgePin?: string }>;
  addMany: (list: Employee[]) => void;
  setStatus: (id: string, status: EmployeeStatus) => void;
}

const fromDraft = (d: EmployeeDraft, prev?: Employee): Employee => ({
  id: d.id,
  name: d.name,
  branchId: d.branchId,
  siteIds: d.siteIds,
  title: d.title,
  phone: d.phone || "—",
  email: d.email,
  app: d.smartphone ? (prev?.app === "installed" ? "installed" : d.invite ? "invited" : "installed") : "none",
  attendance: prev?.attendance ?? 0,
  status: prev?.status ?? "invited",
  contract: d.contract,
  startDate: d.startDate,
  selfie: d.selfie,
});

export const useEmployees = create<EmployeesState>((set, get) => ({
  employees: [],
  upsert: async (draft, originalId) => {
    const remote = employeesRemote.current;
    const prev = originalId ? get().employees.find((e) => e.id === originalId) : undefined;
    if (remote) {
      if (prev) {
        const saved = await remote.update(originalId!, draft);
        set((s) => ({ employees: s.employees.map((e) => (e.id === originalId ? saved : e)) }));
        return {};
      }
      const { employee, badgePin } = await remote.create(draft);
      set((s) => ({ employees: [...s.employees, employee] }));
      return { badgePin };
    }
    const next = fromDraft(draft, prev);
    set((s) => (prev ? { employees: s.employees.map((e) => (e.id === originalId ? next : e)) } : { employees: [...s.employees, { ...next, status: draft.smartphone ? "invited" : "active" }] }));
    return {};
  },
  addMany: (list) => set((s) => ({ employees: [...s.employees, ...list] })),
  setStatus: (id, status) => {
    const mark = employeeEdits.mark([id]);
    set((s) => ({ employees: s.employees.map((e) => (e.id === id ? { ...e, status } : e)) }));
    // When the server refuses, say why and put back only this person's previous status (see `store/optimistic`).
    background(employeesRemote.current?.setStatus(id, status), mark());
  },
}));

const employeeEdits = rowEdits(() => useEmployees.getState().employees, (employees) => useEmployees.setState({ employees }));
