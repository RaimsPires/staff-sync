import type { AdminPage, Permissions, Role, Scope } from "@/types/auth";

const NONE: Permissions = {
  admin: false, edit: false, behalf: false, review: false, approve: false, recommend: false,
  org: false, reports: false, users: false, settings: false, audit: false,
};

const BY_ROLE: Record<Role, Permissions> = {
  admin: { admin: true, edit: true, behalf: true, review: true, approve: true, recommend: true, org: true, reports: true, users: true, settings: true, audit: true },
  branch: { ...NONE, edit: true, behalf: true, review: true, approve: true, org: true, reports: true, users: true },
  site: { ...NONE, behalf: true, recommend: true },
};

/** The admin's default scope. Branch and site defaults come from the grant (see `defaultScope` in `lib/scope.ts`). */
export const DEFAULT_SCOPE: { admin: Scope } = {
  admin: { kind: "company" },
};

export const permissionsFor = (role: Role): Permissions => BY_ROLE[role];

/**
 * Whether `/me`'s permission list lets the user read users and roles. `loadMe` skips the users loader otherwise, so
 * forms must not wait for it.
 */
export const canLoadUsers = (perms: string[]): boolean => perms.includes("users.manage") || perms.includes("roles.manage");

/** The site-manager role's server permissions; mirrors `SITE_MANAGER` in the backend's `users_roles/catalog.py`. */
export const SITE_MANAGER_PERMS = [
  "attendance.view", "attendance.proxy_checkin", "alerts.view", "employees.view", "sites.view", "schedules.view", "leave.view", "leave.recommend",
];

/**
 * Whether `/me`'s permission list lets the user set a site's managers: `sites.manage` plus every site-manager permission
 * (the server refuses with `PRIVILEGE_ESCALATION` otherwise, since a manager would get powers the caller lacks).
 */
export const canSetSiteManagers = (perms: string[]): boolean => perms.includes("sites.manage") && SITE_MANAGER_PERMS.every((p) => perms.includes(p));

/** Whether a role may open a page. The profile page is always allowed. */
export function canAccess(p: Permissions, page: AdminPage): boolean {
  switch (page) {
    case "sites":
      return p.admin || p.org;
    case "reports":
      return p.reports;
    case "users":
      return p.admin || p.users;
    case "audit":
      return p.admin;
    case "settings":
      return p.admin || p.settings;
    default:
      return true;
  }
}

/** Page and action permissions implied by a role's permission list (see `lib/access-catalog.ts`). */
export function permissionsFromList(perms: string[], isAdmin: boolean): Permissions {
  const has = (k: string) => perms.includes(k);
  return {
    admin: isAdmin,
    edit: has("att.edit"),
    behalf: has("proxy.create"),
    review: has("fraud.approve"),
    approve: has("lva.approve"),
    recommend: has("lva.recommend"),
    org: has("site.view") || has("branch.view"),
    reports: has("rep.view"),
    users: has("usr.edit"),
    settings: has("set.edit") || has("bill.edit"),
    audit: has("audit.view"),
  };
}

/** What the signed-in user may do, from the permission list the server reports in `/me`. */
export function permissionsFromBackend(perms: string[]): Permissions {
  const has = (k: string) => perms.includes(k);
  return {
    admin: has("roles.manage") && has("billing.manage"),
    edit: has("attendance.edit"),
    behalf: has("attendance.proxy_checkin"),
    review: has("alerts.resolve"),
    approve: has("leave.approve"),
    recommend: has("leave.recommend"),
    org: has("sites.view") || has("branches.view"),
    reports: has("reports.view"),
    users: has("users.manage"),
    settings: has("settings.manage") || has("billing.manage"),
    audit: has("audit.view"),
  };
}
