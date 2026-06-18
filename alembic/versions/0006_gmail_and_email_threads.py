"""add gmail tokens to users and email_threads to applications

Revision ID: 0006
Revises: 0005
Create Date: 2026-06-18 00:00:00.000000
"""
from typing import Sequence, Union
import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: Union[str, None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("gmail_access_token", sa.Text, nullable=True))
    op.add_column("users", sa.Column("gmail_refresh_token", sa.Text, nullable=True))
    op.add_column("users", sa.Column("gmail_token_expiry", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("gmail_last_sync", sa.DateTime(timezone=True), nullable=True))
    op.add_column("applications", sa.Column("email_threads", sa.Text, nullable=True))


def downgrade() -> None:
    op.drop_column("users", "gmail_access_token")
    op.drop_column("users", "gmail_refresh_token")
    op.drop_column("users", "gmail_token_expiry")
    op.drop_column("users", "gmail_last_sync")
    op.drop_column("applications", "email_threads")
