"""Sites: remember a default break length in minutes

Revision ID: 0006
Revises: 0005
"""
import sqlalchemy as sa
from alembic import op

revision = '0006'
down_revision = '0005'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('sites', sa.Column('default_break_min', sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column('sites', 'default_break_min')
