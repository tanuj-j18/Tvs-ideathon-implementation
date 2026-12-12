# RiDE integrated milestones 3–6

This package is an additive integration on top of the verified Milestone 2 project. It does not replace the existing database or `.env` file.

## Milestone 3 — Zotero integration

Implemented:
- Zotero Desktop Local API status and paginated metadata sync.
- Zotero Web API status and paginated metadata sync (requires user ID and API key).
- Normalization of bibliographic items; notes, annotations and attachment records are excluded from paper metadata.
- DOI-first deduplication with title/year fallback; Zotero item-to-canonical-paper mapping is stored in SQLite.
- PDF attachment sync endpoint that downloads PDF attachments, checks the `%PDF` signature, queues them in the existing document ingestion pipeline, and invokes the same PyMuPDF/OCR/chunking/indexing service.

Endpoints:
- `GET /api/v1/integrations/zotero/status`
- `POST /api/v1/integrations/zotero/sync?library=local|web&limit=1000`
- `POST /api/v1/integrations/zotero/sync-attachments?library=local|web&limit=1000`
- `GET /api/v1/integrations/zotero/papers`

Local API requires Zotero Desktop to be running and its local API preference enabled. Web API requires `ZOTERO_USER_ID` and `ZOTERO_API_KEY`. Attachment endpoint behavior must be confirmed against the user's Zotero installation/account; it is not claimed as live-tested in this build environment.

## Milestone 4 — scholarly and web source adapters

Implemented:
- OpenAlex (existing), Crossref, Semantic Scholar, Scopus and configurable web-search adapter.
- One multi-provider search endpoint that isolates provider failures, returns per-provider warnings and persists normalized results.
- DOI-first deduplication, provider external-ID matching, then title/year fallback.
- Scopus is entitlement/API-key dependent. Web search requires a provider endpoint and bearer key; no search vendor is silently assumed.

Configure optional keys in `backend/.env` using `backend/.env.example` as a guide. Never commit `.env`.

Endpoint:
- `POST /api/v1/sources/search` with JSON `{ "query": "...", "providers": ["openalex", "crossref", "semantic_scholar"], "limit": 10 }`
- `GET /api/v1/sources` reports which optional providers are configured.

## Milestone 5 — hybrid retrieval and research intelligence

Implemented:
- SQLite FTS5 keyword index with insert/update/delete triggers and initial backfill.
- Hybrid retrieval combines FTS5 keyword ranking and each embedding-profile vector ranking using Reciprocal Rank Fusion. Raw scores from different embedding spaces are not compared.
- Keyword search endpoint.
- Cross-paper evidence grouping endpoint.
- Research-gap *candidate* extraction from explicit limitation/future-work language in retrieved passages. It reports evidence snippets and search scope.

Endpoints:
- `GET /api/v1/intelligence/keyword-search?q=...`
- `POST /api/v1/intelligence/compare?query=...&limit=8`
- `POST /api/v1/intelligence/gaps?query=...&limit=12`

Important limitation: citation validation checks that reference IDs exist in the retrieved set; it does not prove semantic entailment. Gap candidates are heuristic signals, not proof that a topic is unexplored. Human review and broader counter-evidence searches remain necessary. A cross-encoder reranker or formal evidence graph is not included and is not claimed.

## Milestone 6 — history, settings and exports

Implemented:
- Research history listing with status/progress metadata.
- Allowlisted, SQLite-persisted non-secret application settings.
- Export of completed research results and retrieved evidence to PDF, DOCX or JSON.
- Report exports preserve evidence labels and include retrieved source passages.

Endpoints:
- `GET /api/v1/history`
- `GET /api/v1/settings`
- `PATCH /api/v1/settings`
- `POST /api/v1/reports/{research_id}/export?format=pdf|docx|json`

Secrets are intentionally not accepted by the settings endpoint. Store provider credentials in the local `.env` during development; production packaging should use the operating system credential store.

## Installation / upgrade

1. Back up the existing `backend/data/ride_research.sqlite3`, `backend/storage/`, and `.env`.
2. Merge this package into the existing project folder, preserving `.env`, `backend/data/`, and `backend/storage/`.
3. In `backend/`, activate the existing virtual environment and run `pip install -r requirements.txt`.
4. Start backend: `uvicorn app.main:app --host 127.0.0.1 --port 8765 --reload`.
5. Open `http://127.0.0.1:8765/docs` to inspect and exercise the new API routes.
6. Start desktop frontend from `desktop/` with `npm install` if dependencies are not installed, then `npm run tauri dev`.

The database migration is additive and runs automatically at backend startup. Keep a backup before upgrading. The desktop workspace includes a Research Tools panel for Zotero sync, multi-source search, evidence comparison, gap candidates, history refresh and exports.

## Verification status

- Backend automated suite in this package: 14 tests passed in the build environment.
- Python backend modules compile successfully.
- PDF and DOCX report generation were exercised in automated tests.
- New API route registration, migration tables, settings, history, keyword/intelligence endpoints and JSON/PDF/DOCX exports were exercised with FastAPI TestClient.
- Live Scopus, Semantic Scholar, Crossref, Web search, Zotero Desktop/Web API calls require the user's network access and/or credentials and cannot be represented as live-tested here.
- Tauri desktop packaging and Windows end-user installation were not executed in this build environment. Frontend build should be run on the target machine after dependency installation.
