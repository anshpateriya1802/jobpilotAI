from fastapi import APIRouter

from backend.api.v1.routes import applications, auth, gmail, hr_contacts, jobs, linkedin, scraper

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(jobs.router)
api_router.include_router(applications.router)
api_router.include_router(gmail.router)
api_router.include_router(scraper.router)
api_router.include_router(linkedin.router)
api_router.include_router(hr_contacts.router)
