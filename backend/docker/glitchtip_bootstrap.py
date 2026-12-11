"""Create the local GlitchTip login, org, team and the backend/admin/mobile projects; print their DSNs.

Run with `make sentry-bootstrap` (it pipes this file into `manage.py shell` inside the glitchtip-web container).
Idempotent: re-running prints the same DSNs. DEV-ONLY: the login below is a fixed value for this local instance.
"""
from allauth.account.models import EmailAddress

from apps.organizations_ext.models import Organization
from apps.projects.models import Project, ProjectKey
from apps.teams.models import Team
from apps.users.models import User

EMAIL = "admin@staffsync.local"
PASSWORD = "glitchtip-dev"  # dev-only, local instance on 127.0.0.1:8001
PROJECTS = {"backend": "python", "admin": "javascript-nextjs", "mobile": "react-native"}

user = User.objects.filter(email=EMAIL).first() or User.objects.create_superuser(email=EMAIL, password=PASSWORD)
EmailAddress.objects.get_or_create(user=user, email=EMAIL, defaults={"primary": True, "verified": True})
org, _ = Organization.objects.get_or_create(slug="staffsync", defaults={"name": "StaffSync"})
if not org.users.filter(pk=user.pk).exists():
    org.add_user(user)
team, _ = Team.objects.get_or_create(slug="staffsync", organization=org)
team.members.add(org.organization_users.get(user=user))

print(f"GlitchTip  http://localhost:8001   login {EMAIL} / {PASSWORD}   (dev-only)")
for slug, platform in PROJECTS.items():
    project, _ = Project.objects.get_or_create(slug=slug, organization=org, defaults={"name": slug, "platform": platform})
    team.projects.add(project)
    key = ProjectKey.objects.filter(project=project).first() or ProjectKey.objects.create(project=project)
    print(f"{slug:8s} {key.get_dsn()}")
