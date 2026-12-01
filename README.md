# JobPilot AI

**Enterprise AI-Powered Career Intelligence Platform**

JobPilot AI is an AI-powered Career Intelligence Platform that aggregates, normalizes, analyzes, ranks, and tracks career opportunities from the internet. It is designed to handle 100,000+ users, millions of job records, and thousands of concurrent automation tasks with high scalability, security, and observability.

## Overview

The platform continuously discovers opportunities, enriches them using AI, matches them against user profiles, assists with applications, tracks progress, and provides advanced analytics.

**Supported Opportunities:** Jobs, Internships, Fellowships, Apprenticeships, Government Jobs/Internships, Graduate Programs, Campus Hiring, Off-campus Drives, Walk-in Drives, Hiring Challenges, Hackathons, Research Programs, and Referral Opportunities.

## Key Features
- **Aggregation & Normalization:** Gather opportunities from hundreds of sources and normalize them into a single, unified schema.
- **AI Enrichment & Parsing:** Extract structured information from job descriptions and resumes using AI.
- **Resume & Cover Letter Engine:** Generate ATS-optimized resumes and personalized cover letters.
- **Matching Engine:** Match opportunities against user profiles with explainable AI scores.
- **Application Assistance:** Track application lifecycles and assist with browser-based applications.
- **Interview & Career Prep:** Generate interview prep materials and recommend learning paths.
- **Analytics & Observability:** Real-time dashboards, tracking, and deep observability across all system components.

## Tech Stack

### Backend
- **Language:** Python 3.13+
- **Framework:** FastAPI
- **ORM & Database:** SQLAlchemy, Alembic, PostgreSQL, pgvector
- **Caching & Queues:** Redis, Celery
- **Automation:** Playwright

### Frontend
- **Framework:** Next.js, React
- **Language:** TypeScript
- **Styling & UI:** TailwindCSS, ShadCN
- **Data Fetching:** React Query

### Infrastructure
- Docker, Docker Compose
- NGINX
- Prometheus, Grafana, Loki, Tempo for observability

## Project Structure

- `backend/` - FastAPI backend application and background workers.
- `frontend/` - Next.js React application.
- `docs/` - Architecture, API, Database, and Deployment documentation.
- `docker/` - Dockerfiles and container configurations.
- `infrastructure/` - Deployment and observability configs (Prometheus, Grafana, etc.).
- `scripts/` - Utility and automation scripts.
- `.github/` - CI/CD pipelines.

## Development Phases
We are building JobPilot AI incrementally:
1. Foundation
2. Architecture
3. Database
4. Authentication
5. Backend APIs
6. Provider Framework
7. Scraper Engine
8. AI Engine
9. Resume Engine
10. Application Engine
11. Frontend
12. Notifications
13. Analytics
14. Testing
15. Deployment

---
*Built with clean architecture, DDD, and SOLID principles.*

<!-- this is a test line -->
<!-- Copilot test: verifying that Copilot AI is functioning correctly (issue #7). No functional code changes made. -->
