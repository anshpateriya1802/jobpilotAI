import enum
import uuid

from sqlalchemy import Enum, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.models.base import AuditMixin, Base, UUIDMixin, VersionMixin


class ApplicationStatus(str, enum.Enum):
    SAVED = "saved"
    APPLYING = "applying"
    APPLIED = "applied"
    SCREENING = "screening"
    INTERVIEW = "interview"
    OFFER = "offer"
    REJECTED = "rejected"
    WITHDRAWN = "withdrawn"


class Application(UUIDMixin, AuditMixin, VersionMixin, Base):
    __tablename__ = "applications"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("jobs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    status: Mapped[ApplicationStatus] = mapped_column(
        Enum(ApplicationStatus, name="applicationstatus", values_callable=lambda x: [e.value for e in x]),
        nullable=False,
        default=ApplicationStatus.SAVED,
    )
    cover_letter: Mapped[str] = mapped_column(Text, nullable=True)
    resume_url: Mapped[str] = mapped_column(String(2048), nullable=True)
    notes: Mapped[str] = mapped_column(Text, nullable=True)
    match_score: Mapped[float] = mapped_column(nullable=True)
    celery_task_id: Mapped[str] = mapped_column(String(255), nullable=True)
    # JSON array of {id, subject, from, date, snippet, gmail_url} found via Gmail sync
    email_threads: Mapped[str] = mapped_column(Text, nullable=True)

    user: Mapped["User"] = relationship("User")
    job: Mapped["Job"] = relationship("Job", back_populates="applications")
