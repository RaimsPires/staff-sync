import { useMemo } from "react";
import { canLoadUsers, canSetSiteManagers } from "@/lib/permissions";
import { useAuth } from "@/store/auth";
import { useEmployees } from "@/store/employees";
import { useLoaded } from "@/store/load-errors";
import { useUsers } from "@/store/users";
import type { ManagedSite } from "@/types/site";

export interface ManagerCandidate {
  /** User id: what `PUT /sites/{id}/managers` takes. */
  id: string;
  name: string;
}

/** Stable fallback so the auth selector doesn't return a fresh array (and re-render) while `me` is null. */
const NO_PERMS: string[] = [];

/**
 * Who the signed-in user may pick as a site manager. `allowed`: they may set managers at all (`canSetSiteManagers`).
 * `ready`: the list they pick from has loaded. People who can read users pick from the users list (once it has loaded:
 * it loads after "org" and can fail on its own); the others, e.g. branch admins, pick from the employees they can see.
 */
export function useManagerCandidates(): { allowed: boolean; ready: boolean; candidates: ManagerCandidate[] } {
  const perms = useAuth((s) => s.me?.permissions ?? NO_PERMS);
  const users = useUsers((s) => s.users);
  const employees = useEmployees((s) => s.employees);
  const usersLoaded = useLoaded("users");
  const allowed = canSetSiteManagers(perms);
  const fromUsers = canLoadUsers(perms);
  const candidates = useMemo<ManagerCandidate[]>(
    () =>
      fromUsers
        ? users.filter((u) => u.status === "active").map((u) => ({ id: u.id, name: u.name }))
        : employees.filter((e) => e.userId && e.status !== "deactivated").map((e) => ({ id: e.userId as string, name: e.name })),
    [fromUsers, users, employees],
  );
  return { allowed, ready: allowed && (!fromUsers || usersLoaded), candidates };
}

/** Display name for a manager's user id: the site's own manager list first (it names people outside the picker), then the candidates. */
export function managerName(id: string, site: ManagedSite | null, candidates: ManagerCandidate[]): string {
  const i = site ? site.managerIds.indexOf(id) : -1;
  return (i >= 0 ? site?.managers[i] : undefined) ?? candidates.find((c) => c.id === id)?.name ?? "—";
}
