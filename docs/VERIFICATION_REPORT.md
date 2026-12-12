# RiDE integrated package verification report

Build snapshot: 2026-10-31

## Automated checks executed

- `PYTHONPATH=. pytest -q` in `backend/`: **14 passed**.
- `python -m compileall -q app`: passed.
- FastAPI TestClient checks: route registration for Zotero, sources, history, settings, keyword search, compare and gap candidates.
- SQLite migration checks: Zotero mapping, FTS5, reports, source sync and provenance tables exist.
- FTS5 insert trigger + keyword retrieval: passed.
- Report export checks: PDF begins with `%PDF`; DOCX is a valid ZIP/OOXML payload; JSON content round-trip passed.

## Not represented as verified

- Live Zotero Desktop or Zotero Web API sync: requires Zotero running / valid API key and library ID on the target machine.
- Live Scopus: requires Elsevier API key and institution entitlement.
- Live Semantic Scholar, Crossref and configurable web-search provider calls: require network availability; optional provider keys may be rate-limited or unavailable.
- Cloud LLM synthesis: requires a valid cloud provider key and model access. The existing extractive fallback remains available.
- Tauri/React production build: package installation timed out in this environment, so no successful `npm run build` or Windows installer build is claimed. Build on the target Windows machine after `npm install`.
- Semantic entailment validation is not implemented as a formal verifier. Current citation validation checks reference IDs only.
- Gap detection is a heuristic extraction of limitations/future-work language, not a claim that a research area is unexplored.

## Upgrade safety

The ZIP intentionally excludes `.env`, local SQLite database files, uploaded PDFs, FAISS indexes, virtual environments, `node_modules`, Python bytecode and test caches. Back up your local database/storage before merging. The schema migrations are additive and preserve existing records.
