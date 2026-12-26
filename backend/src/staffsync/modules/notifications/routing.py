"""Who hears about an event, and how: Settings → Notifications names roles and channels for each one."""

from uuid import UUID

from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from staffsync.modules.employees.models import Employee, EmployeeSite
from staffsync.modules.notifications.service import push_in_app
from staffsync.modules.settings.service import company_settings
from staffsync.modules.users_roles.models import Role, RolePermission, UserRole
from staffsync.modules.users_roles.scope import resolve_access

STAFF_ROLES = {"owner", "viewer", "branch_admin", "site_manager"}  # built-in roles other than "employee"


async def _recipients(session: AsyncSession, company_id: UUID, roles: set[str], perm: str | None, site_id: UUID | None, emp: Employee | None) -> set[UUID]:
    """People whose ticked built-in role covers the place. Someone holding only custom roles is not on the settings
    screen, so they keep hearing by permission (`perm`)."""
    rows = (await session.exec(select(UserRole.user_id, Role.id, Role.key).join(Role, Role.id == UserRole.role_id).where(UserRole.company_id == company_id))).all()
    allowed = set((await session.exec(select(RolePermission.role_id).where(RolePermission.permission == perm))).all()) if perm else set()
    keys: dict[UUID, set[str]] = {}
    role_ids: dict[UUID, set[UUID]] = {}
    for user_id, role_id, key in rows:
        keys.setdefault(user_id, set()).update([key] if key else [])
        role_ids.setdefault(user_id, set()).add(role_id)

    sites = {site_id} if site_id else set()
    if emp and not site_id:
        sites = set((await session.exec(select(EmployeeSite.site_id).where(EmployeeSite.employee_id == emp.id))).all())

    out = set()
    for user_id, held in keys.items():
        staff = held & STAFF_ROLES
        if not (staff & roles or (not staff and role_ids[user_id] & allowed)):
            continue
        _, scope, _, _ = await resolve_access(session, company_id, user_id)
        in_branch = not site_id and emp is not None and scope.branch_ids is not None and emp.branch_id in scope.branch_ids
        if scope.site_ids is None or in_branch or sites & scope.site_ids or (not sites and not emp):
            out.add(user_id)
    if emp and "employee" in roles:
        out.add(emp.user_id)
    return out


async def notify_event(session: AsyncSession, company_id: UUID, event: str, *, title: str, body: str = "", href: str | None = None,
                       perm: str | None = None, site_id: UUID | None = None, employee_id: UUID | None = None, name_for_others: bool = False) -> None:
    """One notification row per recipient, carrying the event's channels; the worker delivers push and e-mail.
    `name_for_others`: everyone except the employee concerned reads that employee's name as the body."""
    rule = (await company_settings(session, company_id, "notifications")).get(event) or {}
    channels = [c for c in rule.get("channels", []) if c in ("in_app", "push", "email")]
    if not channels:
        return
    emp = await session.get(Employee, employee_id) if employee_id else None
    name = None
    if emp and name_for_others:
        from staffsync.modules.auth.models import User

        user = await session.get(User, emp.user_id)
        name = user.full_name if user else None
    for user_id in await _recipients(session, company_id, set(rule.get("roles", [])), perm, site_id, emp):
        push_in_app(session, company_id, user_id, event, title, name if name and user_id != emp.user_id else body, href=href, channels=channels)  # type: ignore[union-attr]
