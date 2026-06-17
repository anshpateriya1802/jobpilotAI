# Graph Report - .  (2026-06-16)

## Corpus Check
- Corpus is ~1,838 words - fits in a single context window. You may not need a graph.

## Summary
- 84 nodes · 116 edges · 12 communities (7 shown, 5 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 11 edges (avg confidence: 0.61)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_Base Data Access Layer|Base Data Access Layer]]
- [[_COMMUNITY_Exception Handling Domain|Exception Handling Domain]]
- [[_COMMUNITY_API Core and Infrastructure|API Core and Infrastructure]]
- [[_COMMUNITY_System Configuration|System Configuration]]
- [[_COMMUNITY_Backend Infrastructure Stack|Backend Infrastructure Stack]]
- [[_COMMUNITY_Architectural Principles|Architectural Principles]]
- [[_COMMUNITY_Base Services Layer|Base Services Layer]]
- [[_COMMUNITY_AI & Data Intelligence|AI & Data Intelligence]]
- [[_COMMUNITY_Database Patterns|Database Patterns]]
- [[_COMMUNITY_EDA Rationale|EDA Rationale]]
- [[_COMMUNITY_Frontend Architecture|Frontend Architecture]]
- [[_COMMUNITY_Service Pattern Rationale|Service Pattern Rationale]]

## God Nodes (most connected - your core abstractions)
1. `JobPilotError` - 14 edges
2. `BaseRepository` - 9 edges
3. `Base` - 8 edges
4. `ModelType` - 6 edges
5. `UUID` - 5 edges
6. `Settings` - 4 edges
7. `ProviderError` - 4 edges
8. `FastAPI` - 4 edges
9. `Environment` - 3 edges
10. `NotFoundError` - 3 edges

## Surprising Connections (you probably didn't know these)
- `JobPilotError` --uses--> `JobPilotError`  [INFERRED]
  backend/main.py → backend/core/exceptions.py
- `JobPilotError` --inherits--> `Exception`  [EXTRACTED]
  backend/core/exceptions.py → backend/main.py
- `FastAPI` --uses--> `JobPilotError`  [INFERRED]
  backend/main.py → backend/core/exceptions.py
- `Request` --uses--> `JobPilotError`  [INFERRED]
  backend/main.py → backend/core/exceptions.py
- `AsyncSession` --uses--> `Base`  [INFERRED]
  backend/repositories/base.py → backend/models/base.py

## Import Cycles
- 1-file cycle: `backend/main.py -> backend/main.py`

## Hyperedges (group relationships)
- **Core Architectural Principles** — architecture_clean_architecture, architecture_ddd, architecture_eda [EXTRACTED 1.00]
- **Backend Implementation Stack** — architecture_backend, requirements_fastapi, requirements_celery, requirements_sqlalchemy [EXTRACTED 1.00]

## Communities (12 total, 5 thin omitted)

### Community 0 - "Base Data Access Layer"
Cohesion: 0.16
Nodes (13): AsyncSession, Any, DeclarativeBase, AuditMixin, Base, Mixin for audit columns., Mixin for UUID primary keys., Mixin for optimistic locking. (+5 more)

### Community 1 - "Exception Handling Domain"
Cohesion: 0.23
Nodes (10): Any, AuthenticationError, ConcurrencyError, JobPilotError, NotFoundError, PermissionError, ProviderError, Errors related to external scrapers or AI providers. (+2 more)

### Community 2 - "API Core and Infrastructure"
Cohesion: 0.16
Nodes (9): jobpilot_exception_handler(), lifespan(), Exception, unhandled_exception_handler(), get_logger(), setup_logging(), FastAPI, JobPilotError (+1 more)

### Community 3 - "System Configuration"
Cohesion: 0.25
Nodes (6): AnyHttpUrl, BaseSettings, Environment, Settings, Enum, str

### Community 4 - "Backend Infrastructure Stack"
Cohesion: 0.50
Nodes (4): Backend (FastAPI + Python), Celery, FastAPI, Redis

### Community 5 - "Architectural Principles"
Cohesion: 0.50
Nodes (4): Clean Architecture, Domain-Driven Design, JobPilot AI, Phase 2: Architecture

### Community 7 - "AI & Data Intelligence"
Cohesion: 0.67
Nodes (3): AI Engine, Data Layer (PostgreSQL), Vector Database (pgvector)

## Knowledge Gaps
- **10 isolated node(s):** `AnyHttpUrl`, `RepoType`, `JobPilot AI`, `Frontend (Next.js + React)`, `Data Layer (PostgreSQL)` (+5 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `JobPilotError` connect `Exception Handling Domain` to `API Core and Infrastructure`?**
  _High betweenness centrality (0.092) - this node is a cross-community bridge._
- **Why does `BaseRepository` connect `Base Data Access Layer` to `Base Services Layer`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `JobPilotError` (e.g. with `FastAPI` and `JobPilotError`) actually correct?**
  _`JobPilotError` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Are the 5 inferred relationships involving `Base` (e.g. with `AsyncSession` and `Any`) actually correct?**
  _`Base` has 5 INFERRED edges - model-reasoned connections that need verification._
- **What connects `AnyHttpUrl`, `Base class for all JobPilot AI exceptions.`, `Errors related to external scrapers or AI providers.` to the rest of the system?**
  _19 weakly-connected nodes found - possible documentation gaps or missing edges._