import enum
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.models.base import AuditMixin, Base, UUIDMixin, VersionMixin


class UserRole(str, enum.Enum):
    ADMIN = "admin"
    USER = "user"


class User(UUIDMixin, AuditMixin, VersionMixin, Base):
    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=True)
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="userrole", values_callable=lambda x: [e.value for e in x]),
        default=UserRole.USER,
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Profile fields
    phone: Mapped[str] = mapped_column(String(50), nullable=True)
    headline: Mapped[str] = mapped_column(String(500), nullable=True)
    location: Mapped[str] = mapped_column(String(255), nullable=True)
    linkedin_url: Mapped[str] = mapped_column(String(2048), nullable=True)
    resume_url: Mapped[str] = mapped_column(String(2048), nullable=True)
    years_of_experience: Mapped[int] = mapped_column(nullable=True)
    resume_path: Mapped[str] = mapped_column(String(2048), nullable=True)
    resume_text: Mapped[str] = mapped_column(Text, nullable=True)
    # JSON array of {name, url} objects — per-user custom scrape sites
    custom_job_sites: Mapped[str] = mapped_column(Text, nullable=True)
    # JSON array of {id, label, query, company_name, location, sites, created_at} — saved searches
    saved_searches: Mapped[str] = mapped_column(Text, nullable=True)

    # Job search preferences
    target_roles: Mapped[str] = mapped_column(Text, nullable=True)
    salary_expectation_min: Mapped[int] = mapped_column(nullable=True)
    salary_expectation_max: Mapped[int] = mapped_column(nullable=True)
    preferred_work_mode: Mapped[str] = mapped_column(String(20), nullable=True)
    preferred_locations: Mapped[str] = mapped_column(Text, nullable=True)

    # Gmail OAuth tokens
    gmail_access_token: Mapped[str] = mapped_column(Text, nullable=True)
    gmail_refresh_token: Mapped[str] = mapped_column(Text, nullable=True)
    gmail_token_expiry: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=True)
    gmail_last_sync: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=True)

    # LinkedIn OAuth + automation
    linkedin_access_token: Mapped[str] = mapped_column(Text, nullable=True)
    linkedin_token_expiry: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=True)
    linkedin_li_at: Mapped[str] = mapped_column(Text, nullable=True)   # session cookie for Playwright
    linkedin_li_name: Mapped[str] = mapped_column(String(255), nullable=True)  # display name from OAuth
    linkedin_li_headline: Mapped[str] = mapped_column(String(500), nullable=True)  # headline from OAuth
    linkedin_note_template: Mapped[str] = mapped_column(Text, nullable=True)  # personalized connection note

    hr_contacts = relationship("HRContact", back_populates="user", lazy="noload", cascade="all, delete-orphan")
