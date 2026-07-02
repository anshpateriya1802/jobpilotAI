"""add linkedin_note_template to users

Revision ID: 0011
Revises: 0010
Create Date: 2026-07-02
"""
from alembic import op
import sqlalchemy as sa

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("linkedin_note_template", sa.Text, nullable=True))


def downgrade():
    op.drop_column("users", "linkedin_note_template")
