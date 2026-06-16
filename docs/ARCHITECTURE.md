# Architecture Overview: JobPilot AI

## 1. System Philosophy
JobPilot AI is an enterprise-grade Career Intelligence Platform built with **Clean Architecture, Domain-Driven Design (DDD), and Event-Driven Architecture (EDA)**. 
The core philosophy is modularity: the system is divided into bounded contexts (AI Engine, Scraper Engine, Provider Framework, Auth, Analytics) that communicate via explicit APIs and message queues.

## 2. High-Level Architecture

### Frontend (Next.js + React)
- **Framework:** Next.js (TypeScript) for Server-Side Rendering (SSR) and optimized performance.
- **State Management:** React Query for server state caching; Zustand/Context for client state.
- **Styling:** TailwindCSS + ShadCN for a consistent, accessible design system.
- **Communication:** REST APIs via FastAPI and Server-Sent Events (SSE) or WebSockets for real-time notifications (e.g., scraping progress, chat).

### Backend (FastAPI + Python 3.13)
- **API Gateway/Routing:** Thin route layer that delegates to services.
- **Service Layer:** Contains business logic and orchestrates domain models.
- **Repositories:** Abstracts database interactions (SQLAlchemy).
- **Workers (Celery):** Handles asynchronous tasks (scraping, AI parsing, emails) via Redis.

### Data Layer
- **Primary Database:** PostgreSQL. Handles structured data (users, jobs, applications) and relational integrity.
- **Vector Database:** pgvector extension in PostgreSQL for embedding storage (resumes, job descriptions) enabling semantic search.
- **Caching/Queues:** Redis.
- **Storage:** Abstraction over Local/S3/R2 for resumes, cover letters, and logs.

### Scraper & Provider Framework
- **Plugin Architecture:** Each provider (e.g., LinkedIn, Greenhouse) is an independent module extending `BaseProvider`.
- **Automation:** Playwright for browser automation, handling complex JS apps and stealth requirements.
- **Resilience:** Managed retries, proxy rotation, CAPTCHA pause-and-resume workflows.

### AI Engine
- **LLM Agnostic:** Communicates with OpenAI, Anthropic, or local models (Ollama) via an abstraction layer.
- **Prompt Management:** Versioned prompts stored separate from code.
- **Capabilities:** Job/Resume parsing, intelligent matching, cover letter generation, and semantic search.

## 3. Deployment & Infrastructure
- **Containerization:** Docker & Docker Compose for local development and deterministic deployments.
- **Observability:** 
  - **Metrics:** Prometheus & Grafana.
  - **Logs:** Loki (structured JSON logging).
  - **Tracing:** Tempo (Correlation IDs).

## 4. Key Design Patterns
- **Repository Pattern:** Isolating the SQLAlchemy logic from business services.
- **Service Pattern:** Encapsulating domain logic.
- **Dependency Injection:** Utilizing FastAPI's `Depends` for managing configurations, database sessions, and services.
- **Event-Driven:** Emitting events for asynchronous processing (e.g., `JobCreated` triggers `MatchResumes` worker).
