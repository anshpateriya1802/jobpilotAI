import enum
import uuid

from sqlalchemy import Enum, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.models.base import AuditMixin, Base, UUIDMixin, VersionMixin


class JobSource(str, enum.Enum):
    LINKEDIN = "linkedin"
    GREENHOUSE = "greenhouse"
    LEVER = "lever"
    WORKDAY = "workday"
    INDEED = "indeed"
    MANUAL = "manual"
    OTHER = "other"


class JobStatus(str, enum.Enum):
    ACTIVE = "active"
    CLOSED = "closed"
    EXPIRED = "expired"


class Job(UUIDMixin, AuditMixin, VersionMixin, Base):
    __tablename__ = "jobs"

    title: Mapped[str] = mapped_column(String(500), nullable=False, index=True)
    company: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    location: Mapped[str] = mapped_column(String(255), nullable=True)
    description: Mapped[str] = mapped_column(Text, nullable=True)
    requirements: Mapped[str] = mapped_column(Text, nullable=True)
    salary_min: Mapped[int] = mapped_column(Integer, nullable=True)
    salary_max: Mapped[int] = mapped_column(Integer, nullable=True)
    salary_currency: Mapped[str] = mapped_column(String(10), nullable=True, default="USD")
    source: Mapped[JobSource] = mapped_column(
        Enum(JobSource, name="jobsource", values_callable=lambda x: [e.value for e in x]),
        nullable=False,
        default=JobSource.MANUAL,
    )
    source_url: Mapped[str] = mapped_column(String(2048), nullable=True, unique=True)
    source_id: Mapped[str] = mapped_column(String(255), nullable=True, index=True)
    status: Mapped[JobStatus] = mapped_column(
        Enum(JobStatus, name="jobstatus", values_callable=lambda x: [e.value for e in x]),
        nullable=False,
        default=JobStatus.ACTIVE,
    )
    is_remote: Mapped[bool] = mapped_column(default=False, nullable=False)
    skills_required: Mapped[list] = mapped_column(ARRAY(String), nullable=True)
    raw_data: Mapped[dict] = mapped_column(JSONB, nullable=True)

    applications: Mapped[list["Application"]] = relationship(
        "Application", back_populates="job", cascade="all, delete-orphan"
    )
