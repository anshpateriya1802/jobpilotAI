from typing import Any, Dict, Optional

from fastapi import HTTPException, status


class JobPilotError(Exception):
    """Base class for all JobPilot AI exceptions."""
    def __init__(
        self,
        message: str,
        status_code: int = status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail: Optional[Any] = None,
    ):
        self.message = message
        self.status_code = status_code
        self.detail = detail
        super().__init__(message)


class NotFoundError(JobPilotError):
    def __init__(self, message: str = "Resource not found", detail: Optional[Any] = None):
        super().__init__(message, status_code=status.HTTP_404_NOT_FOUND, detail=detail)


class ValidationError(JobPilotError):
    def __init__(self, message: str = "Validation failed", detail: Optional[Any] = None):
        super().__init__(message, status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


class AuthenticationError(JobPilotError):
    def __init__(self, message: str = "Authentication failed", detail: Optional[Any] = None):
        super().__init__(message, status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)


class PermissionError(JobPilotError):
    def __init__(self, message: str = "Permission denied", detail: Optional[Any] = None):
        super().__init__(message, status_code=status.HTTP_403_FORBIDDEN, detail=detail)


class ConcurrencyError(JobPilotError):
    def __init__(self, message: str = "Data conflict occurred", detail: Optional[Any] = None):
        super().__init__(message, status_code=status.HTTP_409_CONFLICT, detail=detail)


class ProviderError(JobPilotError):
    """Errors related to external scrapers or AI providers."""
    def __init__(self, message: str = "Provider error", detail: Optional[Any] = None):
        super().__init__(message, status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)
