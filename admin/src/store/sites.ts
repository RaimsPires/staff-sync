import { create } from "zustand";
import { background, rowEdits, together, type Pending } from "@/store/optimistic";
import type { ManagedBranch, ManagedSite } from "@/types/site";

type SiteInput = Omit<ManagedSite, "id"> & { id?: string };

/** Persistence behind the store: set by `services/org` once the user is signed in; absent means local-only. */
export interface SitesRemote {
  /** Creates the site with its managers (`managerIds`) and staff (employee numbers) in one call: a refusal creates nothing. */
  createSite: (site: SiteInput, employeeNos: string[]) => Promise<ManagedSite>;
  updateSite: (id: string, patch: Partial<ManagedSite>) => Promise<void>;
  saveBranch: (branch: ManagedBranch, isNew: boolean) => Promise<ManagedBranch>;
  retireBranch: (id: string, mode: "archive" | "delete", moveTo?: string) => Promise<void>;
  restoreBranch: (id: string) => Promise<void>;
  /** Re-read everything from the API. */
  reload: () => Promise<void>;
}
export const sitesRemote: { current: SitesRemote | null } = { current: null };

interface SitesState {
  sites: ManagedSite[];
  branches: ManagedBranch[];
  /**
   * Creates (no id) or updates a site and resolves with its id. A new site is created with its managers (`managerIds`)
   * and `employeeNos`; an update carries the site only (members are separate lists, see `setSiteMembers`). With a
   * server, both wait for its answer: the store changes only once it accepted, and a refusal rejects, leaving it as it was.
   */
  saveSite: (site: SiteInput, employeeNos?: string[]) => Promise<string>;
  patchSite: (id: string, patch: Partial<ManagedSite>) => void;
  /** Creates (empty id) or updates a branch and resolves with its id. */
  saveBranch: (branch: ManagedBranch) => Promise<string>;
  /** Archives (or deletes) a branch, moving its active sites to `moveTo` first when given. */
  retireBranch: (id: string, mode: "archive" | "delete", moveTo?: string) => void;
  restoreBranch: (id: string) => void;
}

/** Send an optimistic change; when the server refuses, say why and undo only `edit` (see `store/optimistic`). */
function optimistic(send: ((r: SitesRemote) => Promise<unknown>) | null, edit: Pending) {
  const remote = sitesRemote.current;
  background(remote && send ? send(remote) : undefined, edit);
}

export const useSites = create<SitesState>((set, get) => ({
  sites: [],
  branches: [],
  saveSite: async (input, employeeNos = []) => {
    const remote = sitesRemote.current;
    const existing = input.id ? get().sites.find((x) => x.id === input.id) : undefined;
    if (remote && !existing) {
      const created = await remote.createSite(input, employeeNos);
      set((s) => ({ sites: [...s.sites, created] }));
      return created.id;
    }
    const id = input.id ?? `n${Date.now()}`;
    const site: ManagedSite = { ...input, id };
    // The full editor's save: the server first, so the editor reports what it answered (no optimistic success toast).
    if (remote) await remote.updateSite(id, site);
    set((s) => ({ sites: s.sites.some((x) => x.id === id) ? s.sites.map((x) => (x.id === id ? site : x)) : [...s.sites, site] }));
    return id;
  },
  patchSite: (id, patch) => {
    const mark = siteEdits.mark([id]);
    set((s) => ({ sites: s.sites.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
    optimistic((r) => r.updateSite(id, patch), mark());
  },
  saveBranch: async (branch) => {
    const remote = sitesRemote.current;
    const isNew = !get().branches.some((b) => b.id === branch.id);
    const saved = remote ? await remote.saveBranch(branch, isNew) : branch;
    set((s) => ({ branches: s.branches.some((b) => b.id === saved.id) ? s.branches.map((b) => (b.id === saved.id ? saved : b)) : [...s.branches, saved] }));
    return saved.id;
  },
  retireBranch: (id, mode, moveTo) => {
    const moved = moveTo ? get().sites.filter((x) => x.branchId === id).map((x) => x.id) : [];
    const marks = [siteEdits.mark(moved), branchEdits.mark([id])];
    set((s) => ({
      sites: moveTo ? s.sites.map((x) => (x.branchId === id ? { ...x, branchId: moveTo } : x)) : s.sites,
      branches: mode === "delete" ? s.branches.filter((b) => b.id !== id) : s.branches.map((b) => (b.id === id ? { ...b, archived: true } : b)),
    }));
    optimistic((r) => r.retireBranch(id, mode, moveTo), together(...marks));
  },
  restoreBranch: (id) => {
    const mark = branchEdits.mark([id]);
    set((s) => ({ branches: s.branches.map((b) => (b.id === id ? { ...b, archived: false } : b)) }));
    optimistic((r) => r.restoreBranch(id), mark());
  },
}));

const siteEdits = rowEdits(() => useSites.getState().sites, (sites) => useSites.setState({ sites }));
const branchEdits = rowEdits(() => useSites.getState().branches, (branches) => useSites.setState({ branches }));

export const siteRate = (s: ManagedSite): number => (s.active && s.expected ? Math.round((s.present / s.expected) * 100) : 0);
