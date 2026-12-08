# API contract

Base path: `/api/v1`

## Implemented in Milestone 2

| Method | Route | Purpose |
|---|---|---|
| GET | `/health` | Service, capability and local-library status |
| POST | `/documents/upload` | Upload and queue a PDF |
| GET | `/documents` | List imported documents |
| GET | `/documents/{id}` | Document extraction/indexing status |
| POST | `/research` | Create asynchronous research job (202 Accepted) |
| GET | `/research/{id}` | Research status, progress, result and evidence |

## Planned in later milestones

| Method | Route | Purpose |
|---|---|---|
| POST | `/integrations/zotero/connect-local` | Connect local Zotero API |
| POST | `/integrations/zotero/connect-web` | Configure Zotero Web API |
| GET | `/integrations/zotero/status` | Integration status |
| POST | `/integrations/zotero/sync` | Queue library sync |
| POST | `/integrations/scopus/connect` | Configure Scopus credentials |
| GET | `/sources` | List connected and available sources |
| GET | `/research/{id}/results` | Dedicated result endpoint if needed |
| GET | `/reports/{id}` | Retrieve persisted report and citations |
| POST | `/reports/{id}/export` | Export report |

Research and document ingestion are queued. Current background tasks are in-process; a durable worker queue is a later release-hardening requirement.
