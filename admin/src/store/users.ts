import { create } from "zustand";
import { background, rowEdits, type Pending } from "@/store/optimistic";
import type { AccessRole, DashboardUser, RoleDraft } from "@/types/users";

/** Persistence behind the store, installed once the user is signed in (see `services/users`). */
export interface UsersRemote {
  invite: (email: string, roleId: string, scope: DashboardUser["scope"]) => Promise<void>;
  assign: (id: string, roleId: string, scope: DashboardUser["scope"]) => Promise<void>;
  setStatus: (id: string, status: DashboardUser["status"]) => Promise<void>;
  resend: (id: string) => Promise<void>;
  saveRole: (draft: RoleDraft) => Promise<void>;
  deleteRole: (id: string) => Promise<void>;
  reload: () => Promise<void>;
}
export const usersRemote: { current: UsersRemote | null } = { current: null };

/** Run a server change in the background; when it fails, say why and undo only `edit` (see `store/optimistic`). */
function sync(send: (r: UsersRemote) => Promise<void>, edit: Pending) {
  const remote = usersRemote.current;
  background(remote ? send(remote) : undefined, edit);
}

interface UsersState {
  users: DashboardUser[];
  roles: AccessRole[];
  /** Resolves once the server accepted the change (rejects with its message). */
  invite: (email: string, roleId: string, scope: DashboardUser["scope"]) => Promise<void>;
  assign: (id: string, roleId: string, scope: DashboardUser["scope"]) => Promise<void>;
  /**
   * Revoke or restore access. The row changes at once; the promise resolves once the server accepted the change and
   * rejects with its message (the row is put back first), so the caller confirms only what the server kept.
   */
  setStatus: (id: string, status: DashboardUser["status"]) => Promise<void>;
  /** Send the invitation link again; rejects with the server's message. */
  resend: (id: string) => Promise<void>;
  saveRole: (draft: RoleDraft) => Promise<void>;
  deleteRole: (id: string) => void;
}

const titleCase = (s: string) => s.replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const useUsers = create<UsersState>((set) => ({
  users: [],
  roles: [],
  invite: async (email, roleId, scope) => {
    const remote = usersRemote.current;
    if (remote) return remote.invite(email, roleId, scope);
    const user: DashboardUser = { id: `u${Date.now()}`, name: titleCase(email.split("@")[0]), email, roleId, scope, lastActive: null, status: "invited" };
    set((s) => ({ users: [...s.users, user] }));
  },
  assign: async (id, roleId, scope) => {
    const remote = usersRemote.current;
    if (remote) return remote.assign(id, roleId, scope);
    set((s) => ({ users: s.users.map((u) => (u.id === id ? { ...u, roleId, scope } : u)) }));
  },
  setStatus: async (id, status) => {
    const mark = userEdits.mark([id]);
    set((s) => ({ users: s.users.map((u) => (u.id === id ? { ...u, status, lastActive: status === "active" ? null : u.lastActive } : u)) }));
    const edit = mark();
    try {
      await usersRemote.current?.setStatus(id, status);
    } catch (e) {
      edit.settle(false); // undoes only this change; the caller shows why
      throw e;
    }
    edit.settle(true);
  },
  resend: async (id) => {
    await usersRemote.current?.resend(id);
  },
  saveRole: async (d) => {
    const remote = usersRemote.current;
    if (remote) return remote.saveRole(d);
    set((s) => {
      const data = { name: d.name, desc: d.desc, perms: d.perms, scope: "any" as const };
      if (d.id) return { roles: s.roles.map((r) => (r.id === d.id ? { ...r, ...data } : r)) };
      return { roles: [...s.roles, { id: `c${Date.now()}`, builtIn: false, ...data }] };
    });
  },
  deleteRole: (id) => {
    const mark = roleEdits.mark([id]);
    set((s) => ({ roles: s.roles.filter((r) => r.id !== id) }));
    sync((r) => r.deleteRole(id), mark());
  },
}));

const userEdits = rowEdits(() => useUsers.getState().users, (users) => useUsers.setState({ users }));
const roleEdits = rowEdits(() => useUsers.getState().roles, (roles) => useUsers.setState({ roles }));

const isOwner = (roles: AccessRole[], roleId: string) => roles.find((r) => r.id === roleId)?.key === "owner";
export const activeAdmins = (users: DashboardUser[], roles: AccessRole[]) => users.filter((u) => isOwner(roles, u.roleId) && u.status !== "revoked");
export const isOwnerRole = isOwner;
export const usersOfRole = (users: DashboardUser[], roleId: string) => users.filter((u) => u.roleId === roleId && u.status !== "revoked").length;
