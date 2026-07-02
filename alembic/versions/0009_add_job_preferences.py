"""add job preferences to users

Revision ID: 0009
Revises: 0008
Create Date: 2026-07-01
"""
from alembic import op
import sqlalchemy as sa

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("target_roles", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("salary_expectation_min", sa.Integer(), nullable=True))
    op.add_column("users", sa.Column("salary_expectation_max", sa.Integer(), nullable=True))
    op.add_column("users", sa.Column("preferred_work_mode", sa.String(20), nullable=True))
    op.add_column("users", sa.Column("preferred_locations", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "target_roles")
    op.drop_column("users", "salary_expectation_min")
    op.drop_column("users", "salary_expectation_max")
    op.drop_column("users", "preferred_work_mode")
    op.drop_column("users", "preferred_locations")
