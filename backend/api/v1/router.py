from fastapi import APIRouter

from backend.api.v1.routes import applications, auth, jobs

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(jobs.router)
api_router.include_router(applications.router)
