import enum

from sqlalchemy import Boolean, Enum, String, Text
from sqlalchemy.orm import Mapped, mapped_column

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
