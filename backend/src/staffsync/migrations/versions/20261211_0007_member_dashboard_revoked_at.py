"""Company members: remember when dashboard access was revoked from someone who stays an employee

Revision ID: 0007
Revises: 0006
"""
import sqlalchemy as sa
from alembic import op

revision = '0007'
down_revision = '0006'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('company_members', sa.Column('dashboard_revoked_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column('company_members', 'dashboard_revoked_at')
