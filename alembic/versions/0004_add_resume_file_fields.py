"""add resume file fields and task_id to applications

Revision ID: 0004
Revises: 0003
Create Date: 2026-06-17 00:00:00.000000
"""
from typing import Sequence, Union
import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: Union[str, None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("resume_path", sa.String(2048), nullable=True))
    op.add_column("users", sa.Column("resume_text", sa.Text, nullable=True))
    op.add_column("applications", sa.Column("celery_task_id", sa.String(255), nullable=True))


def downgrade() -> None:
    op.drop_column("applications", "celery_task_id")
    op.drop_column("users", "resume_text")
    op.drop_column("users", "resume_path")
