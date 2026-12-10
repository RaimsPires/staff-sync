import { useMemo } from "react";
import { useOrg } from "@/lib/org";
import { effectiveSiteIds, EMPTY_GRANT } from "@/lib/scope";
import { DEFAULT_SCOPE, permissionsFor, permissionsFromBackend, permissionsFromList } from "@/lib/permissions";
import { useHydrated } from "@/lib/use-hydrated";
import { useAuth } from "@/store/auth";
import { usePreview } from "@/store/preview";
import { useSession } from "@/store/session";
import { useUsers } from "@/store/users";

/**
 * What the signed-in user may see: role, permissions, scope and the resulting site ids.
 * Until the persisted session is read on the client it falls back to the default admin so
 * server and client render the same markup.
 */
export function useAccess() {
  const hydrated = useHydrated();
  const storedRole = useSession((s) => s.role);
  const storedScope = useSession((s) => s.scope);
  const role = hydrated ? storedRole : "admin";
  const scope = hydrated ? storedScope : DEFAULT_SCOPE.admin;
  const storedGrant = useSession((s) => s.grant);
  const grant = hydrated ? storedGrant : EMPTY_GRANT;
  const authMe = useAuth((s) => s.me);
  const org = useOrg();
  const siteIds = useMemo(() => effectiveSiteIds(role, scope, org, grant), [role, scope, org, grant]);
  const previewId = usePreview((s) => s.roleId);
  const previewRole = useUsers((s) => s.roles.find((r) => r.id === previewId));
  // Previewing a role swaps the permissions only; the data scope stays the signed-in user's.
  const perms = previewRole ? permissionsFromList(previewRole.perms, previewRole.key === "owner" || previewRole.id === "admin") : authMe ? permissionsFromBackend(authMe.permissions) : permissionsFor(role);
  return { hydrated, role, scope, grant, siteIds, perms, me: authMe ? { name: authMe.full_name, email: authMe.email ?? authMe.phone ?? "" } : { name: "", email: "" }, previewRole: previewRole ?? null };
}
