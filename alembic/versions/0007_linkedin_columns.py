"""add linkedin columns to users

Revision ID: 0007
Revises: 0006
Create Date: 2026-06-27
"""
from alembic import op
import sqlalchemy as sa

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("linkedin_access_token", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("linkedin_token_expiry", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("linkedin_li_at",       sa.Text(), nullable=True))
    op.add_column("users", sa.Column("linkedin_li_name",     sa.String(255), nullable=True))
    op.add_column("users", sa.Column("linkedin_li_headline", sa.String(500), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "linkedin_li_headline")
    op.drop_column("users", "linkedin_li_name")
    op.drop_column("users", "linkedin_li_at")
    op.drop_column("users", "linkedin_token_expiry")
    op.drop_column("users", "linkedin_access_token")
