import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { canLoadUsers, canSetSiteManagers } from "@/lib/permissions";
import { managerRefusal } from "@/services/org";
import { NO_PERMS, useAuth } from "@/store/auth";
import { useEmployees } from "@/store/employees";
import { useLoaded } from "@/store/load-errors";
import { useUsers } from "@/store/users";
import type { ManagedSite } from "@/types/site";

export interface ManagerCandidate {
  /** User id: what `PUT /sites/{id}/managers` takes. */
  id: string;
  name: string;
}

/**
 * Who the signed-in user may pick as a site manager. `allowed`: they may set managers at all (`canSetSiteManagers`).
 * `ready`: the list they pick from has loaded. People who can read users pick from the users list (the "users" load: it
 * comes after "org" and can fail on its own); the others, e.g. branch admins, pick from the employees they can see (the
 * "org" load).
 */
export function useManagerCandidates(): { allowed: boolean; ready: boolean; candidates: ManagerCandidate[] } {
  const perms = useAuth((s) => s.me?.permissions ?? NO_PERMS);
  const users = useUsers((s) => s.users);
  const employees = useEmployees((s) => s.employees);
  const usersLoaded = useLoaded("users");
  const orgLoaded = useLoaded("org");
  const allowed = canSetSiteManagers(perms);
  const fromUsers = canLoadUsers(perms);
  const candidates = useMemo<ManagerCandidate[]>(
    () =>
      fromUsers
        ? users.filter((u) => u.status === "active").map((u) => ({ id: u.id, name: u.name }))
        : employees.filter((e) => e.userId && e.status !== "deactivated").map((e) => ({ id: e.userId as string, name: e.name })),
    [fromUsers, users, employees],
  );
  return { allowed, ready: allowed && (fromUsers ? usersLoaded : orgLoaded), candidates };
}

/** Display name for a manager's user id: the site's own manager list first (it names people outside the picker), then the candidates. */
export function managerName(id: string, site: ManagedSite | null, candidates: ManagerCandidate[]): string {
  return knownName(id, site, candidates) ?? "—";
}

function knownName(id: string, site: ManagedSite | null, candidates: ManagerCandidate[]): string | undefined {
  const i = site ? site.managerIds.indexOf(id) : -1;
  return (i >= 0 ? site?.managers[i] : undefined) || candidates.find((c) => c.id === id)?.name || undefined;
}

/**
 * The message for a manager the server refused (see `managerRefusal`), naming them when the error says who and we know
 * their name; null for any other error.
 */
export function useRefusalMessage(site: ManagedSite | null, candidates: ManagerCandidate[]): (e: unknown) => string | null {
  const t = useTranslations("Sites.toasts.manager");
  return (e) => {
    const refused = managerRefusal(e);
    if (!refused) return null;
    const name = refused.userId ? knownName(refused.userId, site, candidates) : undefined;
    return name ? t(`${refused.kind}Named`, { name }) : t(refused.kind);
  };
}
