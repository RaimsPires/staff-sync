from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import select

from staffsync.common.repository import TenantRepository
from staffsync.common.softdelete import restore, soft_delete
from staffsync.core.audit import audit
from staffsync.core.context import RequestContext
from staffsync.core.errors import Conflict, NotFound, ValidationFailed
from staffsync.modules.auth.models import CompanyMember, User
from staffsync.modules.branches.models import Branch
from staffsync.modules.branches.schemas import BranchCreate, BranchRead, BranchUpdate
from staffsync.modules.employees.models import Employee
from staffsync.modules.leave.models import HolidayCalendar
from staffsync.modules.sites.models import Site
from staffsync.modules.users_roles.catalog import BRANCH_ADMIN
from staffsync.modules.users_roles.models import Role, RolePermission, UserRole
from staffsync.modules.users_roles.service import _cannot_exceed


class BranchRepository(TenantRepository[Branch]):
    model = Branch

    def scope(self, stmt):
        if self.ctx.scope.branch_ids is None:
            return stmt
        allowed = set(self.ctx.scope.branch_ids)
        return stmt.where(Branch.id.in_(allowed)) if allowed else stmt.where(Branch.id.is_(None))


def _tz(name: str) -> None:
    try:
        ZoneInfo(name)
    except ZoneInfoNotFoundError as exc:
        raise ValidationFailed("Unknown timezone") from exc


async def _check_calendar(ctx: RequestContext, calendar_id: UUID | None) -> None:
    """A branch may only use its own company's holiday calendar; another company's looks like a missing one (404)."""
    if calendar_id is None:
        return
    cal = (await ctx.session.exec(select(HolidayCalendar.id).where(HolidayCalendar.id == calendar_id, HolidayCalendar.company_id == ctx.company_id))).first()
    if cal is None:
        raise NotFound("Calendar not found")


async def _check_admins(ctx: RequestContext, user_ids: list[UUID]) -> None:
    """Branch admins must be active members of this company; anyone else looks like nobody (404), as in chat."""
    wanted = set(user_ids)
    if not wanted:
        return
    found = set((await ctx.session.exec(select(CompanyMember.user_id).join(User, User.id == CompanyMember.user_id).where(
        CompanyMember.company_id == ctx.company_id, CompanyMember.status == "active", User.status == "active",
        CompanyMember.user_id.in_(wanted)))).all())  # type: ignore[attr-defined]
    if wanted - found:
        raise NotFound()


async def counts(ctx: RequestContext, branch_ids: list[UUID]) -> dict[UUID, tuple[int, int]]:
    sites = dict((await ctx.session.exec(select(Site.branch_id, func.count()).where(Site.branch_id.in_(branch_ids), Site.status == "active").group_by(Site.branch_id))).all())  # type: ignore[attr-defined]
    emps = dict((await ctx.session.exec(select(Employee.branch_id, func.count()).where(Employee.branch_id.in_(branch_ids), Employee.status != "deactivated").group_by(Employee.branch_id))).all())  # type: ignore[attr-defined]
    return {b: (sites.get(b, 0), emps.get(b, 0)) for b in branch_ids}


async def to_read(ctx: RequestContext, branches: list[Branch]) -> list[BranchRead]:
    c = await counts(ctx, [b.id for b in branches]) if branches else {}
    return [
        BranchRead(**b.model_dump(include=set(BranchRead.model_fields) - {"sites_count", "employees_count", "deleted_at"}),
                   sites_count=c.get(b.id, (0, 0))[0], employees_count=c.get(b.id, (0, 0))[1],
                   deleted_at=b.deleted_at.isoformat() if b.deleted_at else None)
        for b in branches
    ]


async def _admin_plan(ctx: RequestContext, role: Role | None, user_ids: list[UUID]) -> list[UUID]:
    """Who gets a new branch-admin grant -> their ids. Naming admins hands out branch-admin powers, so the caller must hold them
    all. Roles merge into one permission set over one combined scope, so someone whose other roles lack those powers is refused
    (a second role would leak branch-admin powers across the scope of the other); someone whose roles already hold them needs no grant."""
    if not user_ids or role is None:
        return []
    _cannot_exceed(ctx, BRANCH_ADMIN)
    needed = {p.value for p in BRANCH_ADMIN}
    grant: list[UUID] = []
    for uid in dict.fromkeys(user_ids):
        rows = (await ctx.session.exec(select(UserRole).where(UserRole.company_id == ctx.company_id, UserRole.user_id == uid))).all()
        perms = set((await ctx.session.exec(select(RolePermission.permission).where(RolePermission.role_id.in_([r.role_id for r in rows])))).all()) if rows else set()  # type: ignore[attr-defined]
        if rows and not any(r.role_id == role.id for r in rows):
            if not needed <= perms:
                raise Conflict("They already have another role; change it in Users & roles first", code="HAS_OTHER_ROLE", user_id=str(uid))
            continue
        grant.append(uid)
    return grant


async def create(ctx: RequestContext, body: BranchCreate) -> Branch:
    _tz(body.timezone)
    await _check_calendar(ctx, body.holiday_calendar_id)
    await _check_admins(ctx, body.admin_user_ids)
    role = (await ctx.session.exec(select(Role).where(Role.company_id == ctx.company_id, Role.key == "branch_admin"))).first()
    grant = await _admin_plan(ctx, role, body.admin_user_ids)
    branch = Branch(company_id=ctx.company_id, **body.model_dump(exclude={"admin_user_ids"}))
    ctx.session.add(branch)
    try:
        await ctx.session.flush()
    except IntegrityError as exc:
        raise Conflict("A branch with this code already exists", code="CODE_TAKEN") from exc
    # branch admins: grant the branch-admin role scoped to the new branch
    if role:
        for uid in grant:
            ctx.session.add(UserRole(company_id=ctx.company_id, user_id=uid, role_id=role.id, scope_type="branches", scope_ids=[branch.id]))
    audit(ctx, "branch.created", "branch", branch.id, after=body)
    return branch


async def update(ctx: RequestContext, branch: Branch, body: BranchUpdate) -> Branch:
    data = body.model_dump(exclude_unset=True)
    if "timezone" in data:
        _tz(data["timezone"])
    if "holiday_calendar_id" in data:
        await _check_calendar(ctx, data["holiday_calendar_id"])
    before = branch.model_dump(mode="json", include=set(data))  # JSON-safe: the audit row is JSONB and holiday_calendar_id is a UUID
    for k, v in data.items():
        setattr(branch, k, v)
    ctx.session.add(branch)
    try:
        await ctx.session.flush()
    except IntegrityError as exc:
        raise Conflict("A branch with this code already exists", code="CODE_TAKEN") from exc
    audit(ctx, "branch.updated", "branch", branch.id, before=before, after=body.model_dump(mode="json", exclude_unset=True))
    return branch


async def _assert_empty(ctx: RequestContext, branch: Branch) -> None:
    s, e = (await counts(ctx, [branch.id]))[branch.id]
    if s or e:
        raise Conflict(f"Reassign {s} site(s) and {e} employee(s) first", code="BRANCH_NOT_EMPTY", sites=s, employees=e)


async def archive(ctx: RequestContext, branch: Branch) -> Branch:
    await _assert_empty(ctx, branch)
    branch.status = "archived"
    ctx.session.add(branch)
    audit(ctx, "branch.archived", "branch", branch.id)
    return branch


async def delete(ctx: RequestContext, branch: Branch, reason: str) -> None:
    if branch.status != "archived":
        raise Conflict("Archive the branch first", code="NOT_ARCHIVED")
    await _assert_empty(ctx, branch)
    soft_delete(ctx, branch, reason, entity="branch")


async def restore_branch(ctx: RequestContext, branch: Branch) -> Branch:
    """Bring back a deleted branch, or reactivate an archived one."""
    if branch.deleted_at is None and branch.status == "archived":
        branch.status = "active"
        ctx.session.add(branch)
        audit(ctx, "branch.unarchived", "branch", branch.id)
        return branch
    clash = (await ctx.session.exec(select(Branch).where(Branch.company_id == ctx.company_id, Branch.code == branch.code, Branch.id != branch.id))).first()
    if clash:
        raise Conflict("Branch code has been reused; change it before restoring", code="CODE_TAKEN")
    restore(ctx, branch, entity="branch")
    return branch
