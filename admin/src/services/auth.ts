import { api, ApiError } from "@/lib/api";
import { markSignedIn, markSignedOut } from "@/lib/auth-cookie";
import { canLoadUsers } from "@/lib/permissions";
import { defaultScope } from "@/lib/scope";
import { resetCompanyStores } from "@/services/company-reset";
import { installOrgRemotes, loadOrg } from "@/services/org";
import { installLeaveRemote, loadLeave, loadLeaveTypes } from "@/services/leave";
import { billingEnabled } from "@/lib/launch-flags";
import { loadBilling } from "@/services/billing";
import { hydrateProfile, loadSessions } from "@/services/profile";
import { installReportsRemote, loadSavedReports } from "@/services/reports";
import { installScheduleRemote, loadSchedule } from "@/services/schedule";
import { installSettingsRemote, loadSettings } from "@/services/settings";
import { installUsersRemote, loadUsers } from "@/services/users";
import { useAuth, type CompanyBrief, type Me } from "@/store/auth";
import { staleCheck, track, useLoadErrors, type LoadKey } from "@/store/load-errors";
import { useSession } from "@/store/session";
import type { Grant, Role, Scope } from "@/types/auth";

/** "change": the password was given to them (a temporary one), so they must choose their own before anything else. */
export type AuthResult = "ok" | "wrong" | "deactivated" | "locked" | "unverified" | "mfa" | "change" | "offline";

interface LoginOut {
  mfa_required: boolean;
  mfa_ticket?: string | null;
  tokens?: { access_token: string };
  companies: CompanyBrief[];
  must_change_password?: boolean;
}

/** Held between the password step and the two-factor code step. */
let mfaTicket: string | null = null;

/** Sign in with email and password. The refresh cookie is set by the backend; the access token stays in memory. */
export async function authenticate(email: string, password: string): Promise<AuthResult> {
  try {
    const out = await api.login<LoginOut>({ email, password });
    if (out.mfa_required) {
      mfaTicket = out.mfa_ticket ?? null;
      return "mfa";
    }
    if (out.must_change_password) return "change";
    markSignedIn();
    return "ok";
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (e.isNetwork) return "offline";
    if (e.code === "ACCOUNT_LOCKED") return "locked";
    if (e.code === "ACCOUNT_DISABLED") return "deactivated";
    if (e.code === "EMAIL_NOT_VERIFIED") return "unverified";
    if (e.code === "INVALID_CREDENTIALS") return "wrong";
    throw e;
  }
}

/** Role and data scope the UI uses, derived from what the backend says the user may reach. */
export function accessFromMe(me: Me): { role: Role; scope: Scope; grant: Grant } {
  const grant: Grant = { branchIds: me.scope.branch_ids ?? [], siteIds: me.scope.site_ids ?? [] };
  if (me.scope.all) return { role: "admin", scope: defaultScope("admin", grant), grant };
  const role: Role = grant.branchIds.length ? "branch" : "site";
  return { role, scope: defaultScope(role, grant), grant };
}

/** Fetch `/me` and apply it to the stores. */
export async function loadMe(): Promise<Me> {
  // Overtaken by a company switch or sign-out: stop applying this user's data and starting its loads.
  const stale = staleCheck();
  const step = (key: LoadKey, load: () => Promise<unknown>) => (stale() ? Promise.resolve() : track(key, load));
  const me = await api.get<Me>("/me");
  if (stale()) return me;
  useAuth.getState().setMe(me);
  if (me.company_id) {
    const { role, scope, grant } = accessFromMe(me);
    useSession.getState().hydrate(role, scope, grant);
    installOrgRemotes();
    await step("org", loadOrg);
    installScheduleRemote();
    if (me.permissions.includes("schedules.view")) await step("schedule", loadSchedule);
    installLeaveRemote();
    await step("leaveTypes", loadLeaveTypes);
    if (me.permissions.includes("leave.view")) await step("leave", loadLeave);
    installSettingsRemote();
    await step("settings", loadSettings);
    if (billingEnabled && me.permissions.includes("billing.manage")) await step("billing", loadBilling);
    hydrateProfile();
    void step("sessions", loadSessions);
    installReportsRemote();
    if (me.permissions.includes("reports.view")) await step("reports", loadSavedReports);
    installUsersRemote();
    if (canLoadUsers(me.permissions)) await step("users", loadUsers);
  }
  return me;
}

/** On page load: recover the session from the refresh cookie, then read `/me`. False when signed out. */
export async function bootstrap(): Promise<boolean> {
  if (useAuth.getState().me) return true;
  if (!api.isAuthenticated && !(await api.restoreSession())) return false;
  try {
    await loadMe();
    return true;
  } catch {
    return false;
  }
}

/** Replace a temporary password. They are signed in already (with the temporary one), so no current password is asked. */
export async function chooseNewPassword(newPassword: string): Promise<"ok" | "same"> {
  try {
    await api.post("/me/password/initial", { new_password: newPassword });
    markSignedIn();
    return "ok";
  } catch (e) {
    if (e instanceof ApiError && e.code === "PASSWORD_UNCHANGED") return "same";
    throw e;
  }
}

/** Pick a company: the backend issues a token scoped to it. */
export async function selectCompany(companyId: string): Promise<void> {
  const out = await api.post<{ tokens: { access_token: string } }>("/auth/select-company", { company_id: companyId });
  api.setAccessToken(out.tokens.access_token);
  markSignedIn();
  useLoadErrors.getState().reset();
  resetCompanyStores();
  await loadMe();
}

export async function signOut(): Promise<void> {
  try {
    await api.logout();
  } catch {
    // the local session ends either way
  }
  useAuth.getState().setMe(null);
  useLoadErrors.getState().reset();
  resetCompanyStores();
  markSignedOut();
}

/** Second sign-in step: the code from the authenticator app (or a backup code). */
export async function verifyMfa(code: string, trustDevice: boolean): Promise<"ok" | "change" | "wrong" | "expired"> {
  if (!mfaTicket) return "expired";
  try {
    const out = await api.post<{ tokens?: { access_token: string }; must_change_password?: boolean }>("/auth/mfa/verify", { mfa_ticket: mfaTicket, code, trust_device: trustDevice }, { public: true });
    if (!out.tokens) return "wrong";
    api.setAccessToken(out.tokens.access_token);
    mfaTicket = null;
    if (out.must_change_password) return "change";
    markSignedIn();
    return "ok";
  } catch (e) {
    if (e instanceof ApiError && e.code === "MFA_INVALID") return "wrong";
    if (e instanceof ApiError && e.status === 401) return "expired";
    throw e;
  }
}

/** Email a password-reset link. The server answers the same whether or not the address exists. */
export async function requestPasswordReset(email: string): Promise<void> {
  await api.post("/auth/password/forgot", { email }, { public: true });
}

export async function resetPassword(token: string, password: string): Promise<"ok" | "invalid"> {
  try {
    await api.post("/auth/password/reset", { token, password }, { public: true });
    return "ok";
  } catch (e) {
    if (e instanceof ApiError && e.code === "INVALID_TOKEN") return "invalid";
    throw e;
  }
}

export interface InvitePreview {
  company: string | null;
  invited_by: string | null;
  role: string | null;
  /** The system role's key (viewer, site_manager...); null for a custom role. */
  role_key?: string | null;
  email: string | null;
  expired: boolean;
}

/** What an invitation link is for, or null when the link is unknown or already used. */
export async function previewInvitation(token: string): Promise<InvitePreview | null> {
  try {
    return await api.get<InvitePreview>(`/invitations/${encodeURIComponent(token)}`, { public: true });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/** Accept an invitation: sets the password and signs the person in. Resolves "expired" when the link ran out. */
export async function acceptInvitation(token: string, password: string, fullName: string): Promise<"ok" | "expired" | "invalid"> {
  try {
    const out = await api.post<{ access_token: string }>(`/invitations/${encodeURIComponent(token)}/accept`, { password, full_name: fullName || null }, { public: true });
    api.setAccessToken(out.access_token);
    markSignedIn();
    return "ok";
  } catch (e) {
    if (e instanceof ApiError && e.code === "INVITE_EXPIRED") return "expired";
    if (e instanceof ApiError && e.code === "INVITE_INVALID") return "invalid";
    throw e;
  }
}
