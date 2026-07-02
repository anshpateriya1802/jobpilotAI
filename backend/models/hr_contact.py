import uuid
import enum

from sqlalchemy import Boolean, Enum, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.models.base import AuditMixin, Base, UUIDMixin


class ConnectionStatus(str, enum.Enum):
    NOT_SENT = "not_sent"
    PENDING = "pending"
    CONNECTED = "connected"
    DECLINED = "declined"


class HRContact(UUIDMixin, AuditMixin, Base):
    __tablename__ = "hr_contacts"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    title: Mapped[str] = mapped_column(String(500), nullable=True)
    company: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    company_linkedin_url: Mapped[str] = mapped_column(String(2048), nullable=True)
    profile_url: Mapped[str] = mapped_column(String(2048), nullable=True)
    email: Mapped[str] = mapped_column(String(255), nullable=True)
    phone: Mapped[str] = mapped_column(String(50), nullable=True)
    location: Mapped[str] = mapped_column(String(255), nullable=True)
    about: Mapped[str] = mapped_column(Text, nullable=True)

    connection_status: Mapped[ConnectionStatus] = mapped_column(
        Enum(ConnectionStatus, name="connectionstatus", values_callable=lambda x: [e.value for e in x]),
        nullable=False,
        default=ConnectionStatus.NOT_SENT,
    )
    invite_message: Mapped[str] = mapped_column(Text, nullable=True)
    notes: Mapped[str] = mapped_column(Text, nullable=True)

    user = relationship("User", back_populates="hr_contacts", lazy="noload")
