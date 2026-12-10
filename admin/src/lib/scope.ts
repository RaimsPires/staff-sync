import type { Org } from "@/lib/org";
import { DEFAULT_SCOPE } from "@/lib/permissions";
import type { Grant, Role, Scope } from "@/types/auth";
import type { Site } from "@/types/domain";

/** No branches and no sites: what a branch or site role has until `/me` says otherwise. */
export const EMPTY_GRANT: Grant = { branchIds: [], siteIds: [] };

/** The scope a role starts on: the whole company for an admin, else the first granted branch or site. */
export function defaultScope(role: Role, grant: Grant): Scope {
  if (role === "admin") return DEFAULT_SCOPE.admin;
  if (role === "branch") return { kind: "branch", id: grant.branchIds[0] };
  return { kind: "site", id: grant.siteIds[0] };
}

/** Ids of the sites a role may ever see. The scope switcher narrows within this list. */
export function roleSiteIds(role: Role, org: Org, grant: Grant): string[] {
  if (role === "admin") return org.sites.map((s) => s.id);
  if (role === "branch") return org.sites.filter((s) => grant.branchIds.includes(s.branchId)).map((s) => s.id);
  return org.sites.filter((s) => grant.siteIds.includes(s.id)).map((s) => s.id);
}

/** Branches a role may pick in the scope switcher and search: all for an admin, the granted ones for a branch manager. */
export function roleBranches(role: Role, org: Org, grant: Grant): Org["branches"] {
  if (role === "admin") return org.branches;
  if (role === "branch") return org.branches.filter((b) => grant.branchIds.includes(b.id));
  return [];
}

function resolve(role: Role, scope: Scope, org: Org, grant: Grant): string[] {
  const allowed = roleSiteIds(role, org, grant);
  if (scope.kind === "company") return allowed;
  if (scope.kind === "branch") {
    const branch = org.branches.find((b) => b.id === scope.id);
    return (branch?.siteIds ?? []).filter((id) => allowed.includes(id));
  }
  return scope.id && allowed.includes(scope.id) ? [scope.id] : [];
}

/** Whether a scope is usable for a role, i.e. it resolves to at least one site. */
export const isValidScope = (role: Role, scope: Scope, org: Org, grant: Grant): boolean => resolve(role, scope, org, grant).length > 0;

/**
 * Ids of the sites a role sees once the scope switcher narrows its access. A scope that no longer
 * matches the role (for example saved by an older version) falls back to the role's default scope
 * instead of producing empty screens. A branch or site role with an empty grant sees no sites.
 */
export function effectiveSiteIds(role: Role, scope: Scope, org: Org, grant: Grant): string[] {
  const ids = resolve(role, scope, org, grant);
  return ids.length > 0 ? ids : resolve(role, defaultScope(role, grant), org, grant);
}

export const sitesIn = (ids: string[], org: Org): Site[] => org.sites.filter((s) => ids.includes(s.id));
