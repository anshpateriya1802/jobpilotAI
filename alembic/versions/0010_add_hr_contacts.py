"""add hr_contacts table

Revision ID: 0010
Revises: 0009
Create Date: 2026-07-02
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "hr_contacts",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("title", sa.String(500), nullable=True),
        sa.Column("company", sa.String(255), nullable=False),
        sa.Column("company_linkedin_url", sa.String(2048), nullable=True),
        sa.Column("profile_url", sa.String(2048), nullable=True),
        sa.Column("email", sa.String(255), nullable=True),
        sa.Column("phone", sa.String(50), nullable=True),
        sa.Column("location", sa.String(255), nullable=True),
        sa.Column("about", sa.Text, nullable=True),
        sa.Column(
            "connection_status",
            sa.Enum("not_sent", "pending", "connected", "declined", name="connectionstatus"),
            nullable=False,
            server_default="not_sent",
        ),
        sa.Column("invite_message", sa.Text, nullable=True),
        sa.Column("notes", sa.Text, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index("ix_hr_contacts_user_id", "hr_contacts", ["user_id"])
    op.create_index("ix_hr_contacts_company", "hr_contacts", ["company"])


def downgrade():
    op.drop_table("hr_contacts")
    op.execute("DROP TYPE IF EXISTS connectionstatus")
