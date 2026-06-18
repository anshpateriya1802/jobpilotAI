"""add user profile fields

Revision ID: 0003
Revises: 0002
Create Date: 2026-06-17 00:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: Union[str, None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("phone", sa.String(50), nullable=True))
    op.add_column("users", sa.Column("headline", sa.String(500), nullable=True))
    op.add_column("users", sa.Column("location", sa.String(255), nullable=True))
    op.add_column("users", sa.Column("linkedin_url", sa.String(2048), nullable=True))
    op.add_column("users", sa.Column("resume_url", sa.String(2048), nullable=True))
    op.add_column("users", sa.Column("years_of_experience", sa.Integer, nullable=True))


def downgrade() -> None:
    op.drop_column("users", "years_of_experience")
    op.drop_column("users", "resume_url")
    op.drop_column("users", "linkedin_url")
    op.drop_column("users", "location")
    op.drop_column("users", "headline")
    op.drop_column("users", "phone")
