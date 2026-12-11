"""List site managers whose roles no longer carry the site-manager powers (read-only).

A SiteManager link is a gap when the person holds no `site_manager` role and the permissions of all their roles together
do not cover the site-manager catalog: they are named as manager of a site but cannot run it. Nothing is changed; the
transaction is read-only. Always exits 0.

    uv run python scripts/report_site_manager_gaps.py
"""

import asyncio
from collections import defaultdict
from uuid import UUID

from sqlalchemy import text
from sqlmodel import select

import staffsync.models  # noqa: F401  (map every table)
from staffsync.core.db import SessionLocal, set_tenant
from staffsync.modules.auth.models import User
from staffsync.modules.companies.models import Company
from staffsync.modules.sites.models import Site, SiteManager
from staffsync.modules.users_roles.catalog import SITE_MANAGER
from staffsync.modules.users_roles.models import Role, RolePermission, UserRole

NEEDED = {p.value for p in SITE_MANAGER}


async def main() -> None:
    gaps = 0
    async with SessionLocal() as session:
        async with session.begin():
            await session.exec(text("SET TRANSACTION READ ONLY"))  # type: ignore[call-overload]
            await set_tenant(session, None, bypass=True)
            links = (await session.exec(
                select(Company.name, Site.name, User.id, User.email, SiteManager.company_id)  # type: ignore[call-overload]
                .join(Site, Site.id == SiteManager.site_id)  # type: ignore[arg-type]
                .join(Company, Company.id == SiteManager.company_id)  # type: ignore[arg-type]
                .join(User, User.id == SiteManager.user_id)  # type: ignore[arg-type]
                .order_by(Company.name, Site.name, User.email)
            )).all()
            roles: dict[tuple[UUID, UUID], list[Role]] = defaultdict(list)
            for ur, role in (await session.exec(select(UserRole, Role).join(Role, Role.id == UserRole.role_id))).all():  # type: ignore[arg-type]
                roles[(ur.company_id, ur.user_id)].append(role)
            perms: dict[UUID, set[str]] = defaultdict(set)
            for rid, perm in (await session.exec(select(RolePermission.role_id, RolePermission.permission))).all():
                perms[rid].add(perm)
            for company, site, user_id, email, company_id in links:
                held = roles[(company_id, user_id)]
                if any(r.key == "site_manager" for r in held):
                    continue
                if NEEDED <= set().union(*(perms[r.id] for r in held)):
                    continue
                gaps += 1
                names = ", ".join(sorted(r.name for r in held)) or "(no role)"
                print(f"{company}\t{site}\t{email or user_id}\t{names}")
    print(f"{gaps} site-manager link(s) without site-manager powers")


if __name__ == "__main__":
    asyncio.run(main())
