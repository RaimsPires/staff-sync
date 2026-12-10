import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_SCOPE } from "@/lib/permissions";
import { getOrg } from "@/lib/org";
import { defaultScope, EMPTY_GRANT, isValidScope } from "@/lib/scope";
import type { Grant, Role, Scope } from "@/types/auth";

interface SessionState {
  role: Role;
  scope: Scope;
  /** The branches and sites `/me` grants a branch or site manager. */
  grant: Grant;
  sidebarCollapsed: boolean;
  setRole: (role: Role) => void;
  setScope: (scope: Scope) => void;
  /** Apply the role, scope and grant the backend gave (no validation against the loaded org). */
  hydrate: (role: Role, scope: Scope, grant: Grant) => void;
  toggleSidebar: () => void;
}

const ROLES: Role[] = ["admin", "branch", "site"];

/** Bump when the shape or meaning of persisted data changes. */
const VERSION = 3;

const asGrant = (g: unknown): Grant => {
  const o = (g ?? {}) as Partial<Grant>;
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return { branchIds: ids(o.branchIds), siteIds: ids(o.siteIds) };
};

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      role: "admin",
      scope: DEFAULT_SCOPE.admin,
      grant: EMPTY_GRANT,
      sidebarCollapsed: false,
      setRole: (role) => set({ role, scope: defaultScope(role, get().grant) }),
      setScope: (scope) => set(isValidScope(get().role, scope, getOrg(), get().grant) ? { scope } : {}),
      hydrate: (role, scope, grant) => set({ role, scope, grant }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
    }),
    {
      name: "staffsync-session",
      version: VERSION,
      // Versions 1 and 2 had no grant, and their branch and site scopes pointed at the built-in demo company's
      // branch and site. Keep only a company scope; anything else falls back to the role's default, and the next
      // `loadMe()` hydrates role, scope and grant from `/me` anyway.
      migrate: (persisted) => {
        const old = (persisted ?? {}) as Partial<SessionState>;
        const role = ROLES.includes(old.role as Role) ? (old.role as Role) : "admin";
        const scope = old.scope?.kind === "company" && role === "admin" ? old.scope : defaultScope(role, EMPTY_GRANT);
        return { role, scope, grant: EMPTY_GRANT, sidebarCollapsed: !!old.sidebarCollapsed } as SessionState;
      },
      // Never keep a scope that would leave the role with nothing to show under its grant.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<SessionState>;
        const role = ROLES.includes(saved.role as Role) ? (saved.role as Role) : current.role;
        const grant = saved.grant ? asGrant(saved.grant) : current.grant;
        const scope = saved.scope && isValidScope(role, saved.scope, getOrg(), grant) ? saved.scope : defaultScope(role, grant);
        return { ...current, role, scope, grant, sidebarCollapsed: saved.sidebarCollapsed ?? current.sidebarCollapsed };
      },
    },
  ),
);
