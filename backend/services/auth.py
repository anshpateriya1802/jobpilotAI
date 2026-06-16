import uuid
from typing import Optional

from backend.core.exceptions import JobPilotError
from backend.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    get_password_hash,
    verify_password,
)
from backend.models.user import User
from backend.repositories.user import UserRepository
from backend.schemas.user import TokenResponse, UserCreate


class AuthenticationError(JobPilotError):
    def __init__(self, message: str = "Authentication failed"):
        super().__init__(message=message, status_code=401)


class ConflictError(JobPilotError):
    def __init__(self, message: str = "Resource already exists"):
        super().__init__(message=message, status_code=409)


class AuthService:
    def __init__(self, user_repo: UserRepository):
        self.user_repo = user_repo

    async def register(self, user_in: UserCreate) -> User:
        existing = await self.user_repo.get_by_email(user_in.email)
        if existing:
            raise ConflictError(f"Email {user_in.email} already registered")

        return await self.user_repo.create({
            "email": user_in.email,
            "hashed_password": get_password_hash(user_in.password),
            "full_name": user_in.full_name,
        })

    async def login(self, email: str, password: str) -> TokenResponse:
        user = await self.user_repo.get_active_by_email(email)
        if not user or not verify_password(password, user.hashed_password):
            raise AuthenticationError("Invalid email or password")
        if not user.is_active:
            raise AuthenticationError("Account is inactive")

        return TokenResponse(
            access_token=create_access_token(user.id),
            refresh_token=create_refresh_token(user.id),
        )

    async def refresh(self, refresh_token: str) -> TokenResponse:
        payload = decode_token(refresh_token)
        if not payload or payload.get("type") != "refresh":
            raise AuthenticationError("Invalid or expired refresh token")

        user_id = payload.get("sub")
        user = await self.user_repo.get(uuid.UUID(user_id))
        if not user or not user.is_active:
            raise AuthenticationError("User not found or inactive")

        return TokenResponse(
            access_token=create_access_token(user.id),
            refresh_token=create_refresh_token(user.id),
        )

    async def get_current_user(self, token: str) -> Optional[User]:
        payload = decode_token(token)
        if not payload or payload.get("type") != "access":
            raise AuthenticationError("Invalid or expired access token")

        user_id = payload.get("sub")
        user = await self.user_repo.get(uuid.UUID(user_id))
        if not user or not user.is_active:
            raise AuthenticationError("User not found or inactive")
        return user
