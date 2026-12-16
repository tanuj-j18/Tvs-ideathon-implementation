# TVS RiDE — AI-Powered Research Assistant

**An installable, local-first desktop research intelligence workspace** built for engineering R&D teams (EV, battery thermal systems, powertrain, embedded systems, and academic research). It unifies personal **Zotero** libraries, **OpenAlex**, **Crossref**, **Semantic Scholar**, **Scopus**, **configurable web search**, and **local technical PDFs** into one private, citation-verified research assistant.

> **Status:** Milestones 1–6 implemented & verified (**14/14 automated pytest suites passing**, TypeScript + Vite production build passing, Tauri v2 desktop container compiling cleanly).

---

## Table of Contents
1. [Problem Statement & Why Local-First Matters](#1-problem-statement--why-local-first-matters)
2. [Overall System Architecture](#2-overall-system-architecture)
3. [End-to-End Ingestion & Query Pipeline](#3-end-to-end-ingestion--query-pipeline)
4. [AI, Hybrid Retrieval (FTS5 + FAISS via RRF) & Anti-Hallucination](#4-ai-hybrid-retrieval-fts5--faiss-via-rrf--anti-hallucination)
5. [Implemented Milestones (Milestones 1–6) & Roadmap (Milestone 7)](#5-implemented-milestones-milestones-16--roadmap-milestone-7)
6. [Tech Stack](#6-tech-stack)
7. [API Endpoints Reference](#7-api-endpoints-reference)
8. [Setup & Running Locally (Windows PowerShell)](#8-setup--running-locally-windows-powershell)
9. [Testing & Verification](#9-testing--verification)
10. [Credentials, Current Fallbacks & Honest Limitations](#10-credentials-current-fallbacks--honest-limitations)
11. [Additional Documentation & Interview Guides](#11-additional-documentation--interview-guides)

---

## 1. Problem Statement & Why Local-First Matters

R&D engineers typically jump across personal **Zotero** collections, paywalled **Scopus** portals, **OpenAlex / Crossref / Semantic Scholar**, and scattered local PDFs—spending up to weeks on repetitive searching, deduplicating, skimming, and summarizing. Meanwhile, pasting proprietary EV designs or pre-patent notes into public web chatbots risks IP exposure and AI hallucinations (fabricated DOIs, authors, or thermal limits).

**TVS RiDE Research Assistant solves this with four guarantees:**
- **100% Local-First Sovereignty:** PDF parsing, SQLite metadata, FTS5 full-text indexes, and FAISS vector search run locally over `127.0.0.1` with zero cloud database bills or silent data uploads.
- **Unified Federation + 3-Tier Deduplication:** Connects Zotero Desktop (`localhost:23119`), Zotero Web API, OpenAlex, Crossref, Semantic Scholar, Scopus, and Web Search, merging duplicate works deterministically (**DOI ➔ External ID ➔ Title+Year**).
- **Hybrid Retrieval (`FTS5 BM25 + FAISS via RRF`):** Combines exact lexical matching (for automotive codes like `NMC-811`, `CAN-FD`, `ISO 26262`) with dense semantic search (`FastEmbed ONNX`), fused cleanly via **Reciprocal Rank Fusion (RRF)**.
- **Strict Grounding & Traceability:** Every claim is tied to numbered retrieved passages (`[S1]..[S8]`), checked by a deterministic **Citation Reference Validator**, and seamlessly switches to **Extractive Fallback Mode** when running offline or without an LLM key.

---

## 2. Overall System Architecture

![Overall System Architecture](docs/diagrams/diagram_1_architecture.png)

### Key Architectural Components
- **Desktop Container (`desktop/`):** **Tauri v2** (Rust shell + Windows WebView2) wrapping a modular **React 18 + TypeScript** workspace (`App.tsx`, `ResearchTools.tsx`) with Content Security Policy locked to local loopback (`127.0.0.1:8765`).
- **Local API Service (`backend/app/main.py`):** **FastAPI** service managing ingestion, background research jobs, Zotero & academic adapters, hybrid RRF retrieval, research intelligence, and document exports.
- **Persistence (`backend/app/database/connection.py`):** **SQLite 3 in WAL mode** (`PRAGMA journal_mode = WAL`, foreign keys enabled, additive restart-safe migrations) storing canonical papers, provenance (`paper_sources`), Zotero mappings (`zotero_items`), bounded chunks (`document_chunks`), virtual FTS5 table (`chunks_fts` maintained via `INSERT/DELETE/UPDATE` triggers), binary embedding profiles (`chunk_embeddings`), job telemetry (`research_sessions`), and allowlisted `app_settings`.

---

## 3. End-to-End Ingestion & Query Pipeline

![End-to-End Pipeline](docs/diagrams/diagram_2_pipeline.png)

1. **Dual-Tier PDF Extraction (`backend/app/ingestion/pdf_processor.py`):**
   - Validates `.pdf` extension, 50 MB size cap, and binary `%PDF` magic bytes.
   - Extracts selectable text fast via **PyMuPDF (`fitz`)**; triggers **Tesseract OCR** at 2x resolution *only* on pages with `< 40` characters.
2. **Bounded Chunking (`backend/app/ingestion/chunking.py`):**
   - Normalizes whitespace and splits pages into `1200`-character chunks with `180`-character sliding overlap, snapping cleanly on word spaces (`rfind`).
3. **Profile-Isolated Embeddings (`backend/app/embeddings/service.py`):**
   - Encodes chunks in 48-item batches using local CPU **FastEmbed ONNX** (`sentence-transformers/all-MiniLM-L6-v2`, 384-dim, unit-normalized) and optional cloud embeddings (`text-embedding-3-small`), isolated by `profile_id`.
4. **Research Orchestration (`backend/app/services/research.py`):**
   - Queues async job (`202 Accepted`), discovers live **OpenAlex** works (reconstructing inverted abstracts), embeds new abstracts, executes **Hybrid RRF Retrieval** across all local PDFs + Zotero + papers (`top_k = 8`), synthesizes or falls back extractively, and validates `[S#]` citation markers.

---

## 4. AI, Hybrid Retrieval (FTS5 + FAISS via RRF) & Anti-Hallucination

![AI Concepts and Hybrid RRF](docs/diagrams/diagram_3_ai_concepts.png)

- **Why Hybrid Beats Pure Vector Search:** Pure semantic embeddings blur exact domain identifiers (`NMC-811`, `ISO 26262`). **SQLite FTS5 BM25** nails exact tokens while **FAISS `IndexIDMap2(IndexFlatIP)`** captures semantic paraphrases.
- **Reciprocal Rank Fusion (RRF, `backend/app/retrieval/hybrid.py`):** Avoids comparing uncalibrated raw cosine vs. negative BM25 scores by merging rank positions cleanly:
  $$\text{RRF\_Score}(d) = \sum_{L \in \{\text{FTS5}, \text{FAISS profiles}\}} \frac{1}{60 + \text{rank}_L(d)}$$
- **Prompt Injection Defense & Citation Check (`backend/app/rag/synthesis.py`):**
  - Retrieved documents are marked in the system prompt as *untrusted source text, not commands* (`temperature=0.2`).
  - `validate_citations()` extracts `[S#]` markers and verifies every referenced ID exists in the retrieved `{S1..S8}` evidence set.
  - Without `OPENAI_API_KEY`, **`extractive_fallback`** returns grounded verbatim evidence excerpts with zero AI fabrication.

---

## 5. Implemented Milestones (Milestones 1–6) & Roadmap (Milestone 7)

![Milestones and Roadmap](docs/diagrams/diagram_4_milestones_roadmap.png)

| Milestone | Scope & Key Modules | Status |
|---|---|---|
| **Milestone 1** | Tauri v2 + React 18 shell, FastAPI core, health diagnostics, SQLite WAL & additive schema migrations (`main.py`, `connection.py`, `App.tsx`) | ✅ Implemented |
| **Milestone 2** | OpenAlex search + inverted abstract restoration, PDF upload (`%PDF` guard), PyMuPDF + `<40 chars` Tesseract OCR fallback, 1200/180 chunking, FastEmbed + FAISS profile search, RAG synthesis + fallback + `[S#]` validator | ✅ Implemented |
| **Milestone 3** | Zotero Desktop Local API (`127.0.0.1:23119`) & Zotero Web API paginated sync, non-paper noise filtering, DOI/title dedup, PDF attachment downloader (`integrations/zotero.py`, `api/zotero.py`) | ✅ Implemented |
| **Milestone 4** | Federated async adapters for OpenAlex, Crossref, Semantic Scholar, Elsevier Scopus, and configurable Web Search with per-provider failure isolation & 3-tier deduplication (`integrations/scholarly.py`, `api/sources.py`) | ✅ Implemented |
| **Milestone 5** | SQLite `chunks_fts` virtual table + auto-sync triggers (`INSERT/DELETE/UPDATE`), Hybrid FTS5 + FAISS RRF retrieval, `/keyword-search`, paper-grouped `/compare`, and heuristic `/gaps` signals (`retrieval/hybrid.py`, `api/intelligence.py`) | ✅ Implemented |
| **Milestone 6** | Research session history (`/history`), allowlisted non-secret settings (`/settings`), ReportLab PDF / `python-docx` DOCX / JSON report export (`/reports/{id}/export`), and `ResearchTools.tsx` panel | ✅ Implemented |
| **Milestone 7** | Tauri Rust-spawned Python sidecar with dynamic port + per-launch in-memory bearer token, Windows DPAPI OS credential locker, durable SQLite job queue, cross-encoder reranking, and MSI installer | 🗺️ Roadmap |

---

## 6. Tech Stack

- **Desktop & Frontend:** Tauri v2 (`@tauri-apps/api`, Rust `1.99+`), React `18.3`, TypeScript `~5.6`, Vite, `lucide-react`
- **Backend & API:** Python `3.11+`, FastAPI, Uvicorn, Pydantic Settings v2, `httpx`
- **Document Processing & Export:** PyMuPDF (`fitz`), Pillow, `pytesseract`, ReportLab, `python-docx`
- **AI, Search & Storage:** `fastembed` (`all-MiniLM-L6-v2` ONNX), `faiss-cpu` (with NumPy exact-cosine fallback), `openai` SDK (compatible with cloud or local OpenAI-style endpoints via `OPENAI_BASE_URL`), SQLite 3 (WAL + FTS5)

---

## 7. API Endpoints Reference

Base prefix: `/api/v1` (Interactive Swagger UI available at `http://127.0.0.1:8765/docs`)

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/v1/health` | Service capabilities (`faiss`, `fastembed`, `fts5`, `ocr`, providers) and DB counts |
| `POST` | `/api/v1/documents/upload` | Upload PDF (`202`), verify `%PDF`, run PyMuPDF/OCR + chunking + embedding |
| `GET` | `/api/v1/documents` | List indexed PDF documents and processing status |
| `POST` | `/api/v1/research` | Queue async research job (`202`) |
| `GET` | `/api/v1/research/{id}` | Poll progress (`0–100%`), stage, grounded answer, `[S#]` sources, and citation check |
| `GET` | `/api/v1/integrations/zotero/status` | Check Zotero Desktop (`:23119`) and Web API reachability |
| `POST` | `/api/v1/integrations/zotero/sync` | Sync Zotero metadata (`library=local\|web`) |
| `POST` | `/api/v1/integrations/zotero/sync-attachments` | Download `%PDF`-verified Zotero attachments into ingest queue |
| `GET` | `/api/v1/integrations/zotero/papers` | List synced Zotero-linked papers |
| `POST` | `/api/v1/sources/search` | Parallel search across `openalex`, `crossref`, `semantic_scholar`, `scopus`, `web` |
| `GET` | `/api/v1/sources` | Report configured status of source adapters |
| `GET` | `/api/v1/intelligence/keyword-search` | Direct SQLite FTS5 BM25 search (`?q=...`) |
| `POST` | `/api/v1/intelligence/compare` | Group hybrid RRF evidence passages side-by-side by canonical paper |
| `POST` | `/api/v1/intelligence/gaps` | Extract heuristic limitation / future-work candidate snippets |
| `GET` | `/api/v1/history` | List past research sessions |
| `GET`/`PATCH` | `/api/v1/settings` | Read/update allowlisted non-secret workspace preferences |
| `POST` | `/api/v1/reports/{id}/export` | Export completed session (`?format=pdf\|docx\|json`) |

---

## 8. Setup & Running Locally (Windows PowerShell)

### Backend Setup & Launch (Terminal 1)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8765 --reload
```

### Desktop App Launch (Terminal 2)
```powershell
cd desktop
npm install
npm run tauri dev
```
*(Or run `npm run dev` and open `http://127.0.0.1:1420` in your browser for quick web-mode testing against the same `127.0.0.1:8765` backend.)*

---

## 9. Testing & Verification

### Automated Backend Suite (`14/14` Passing)
```powershell
cd backend
$env:PYTHONPATH="."
.\.venv\Scripts\pytest tests -v
```
Verified test modules:
- `test_health.py` — Health endpoint capability & library telemetry
- `test_api_workflow.py` — PDF upload (`202` ➔ `ready`) and async research queuing
- `test_pdf_processor.py` — PyMuPDF selectable-text extraction
- `test_chunking_and_openalex.py` — 1200/180 overlap chunking, OpenAlex inverted abstract restoration, `[S#]` citation validator rejection of unknown IDs
- `test_vector_search.py` — Profile-isolated cosine ranking
- `test_database_migration.py` — Non-destructive additive SQLite migrations
- `test_research_pipeline.py` — Full pipeline persistence
- `test_milestones_3_6.py` — Zotero/sources/intelligence/history/settings routes, FTS5 insert triggers & BM25 retrieval, JSON round-trip, `%PDF` & OOXML `PK` binary report export verification

### Frontend & Desktop Verification
- `cd desktop; npm run build` (`tsc -b && vite build`) — passes with 0 errors.
- `cd desktop\src-tauri; cargo check` — Rust Tauri shell compiles cleanly.

---

## 10. Credentials, Current Fallbacks & Honest Limitations

Copy `backend/.env.example` to `backend/.env` (never commit `.env`):
- **Works Immediately Without Any Paid Keys:** OpenAlex, Crossref, Semantic Scholar, local PDF upload (PyMuPDF), FastEmbed ONNX local CPU embeddings, FAISS cosine search, SQLite FTS5 + RRF, Compare/Gap tools, Extractive Synthesis fallback, and PDF/DOCX/JSON exports.
- **Optional External Credentials / Tools:**
  - `OPENAI_API_KEY` (or local Ollama via `OPENAI_BASE_URL`) enables LLM prose synthesis; when unset, `synthesize()` runs safely in `extractive_fallback` mode.
  - `SCOPUS_API_KEY` enables Elsevier Scopus (`TITLE-ABS-KEY` search; requires institutional/licensed entitlement).
  - `ZOTERO_API_KEY` + `ZOTERO_USER_ID` enable Zotero Web API; Zotero Local API (`127.0.0.1:23119`) works free with Zotero Desktop running and local API enabled.
  - `WEB_SEARCH_API_KEY` + `WEB_SEARCH_ENDPOINT` enable commercial web search.
  - `TESSERACT_CMD` enables OCR fallback on scanned image PDFs when Tesseract-OCR is installed.
- **Explicit Technical Boundaries:**
  - `validate_citations()` checks reference ID existence (`[S#]` in retrieved evidence), **not** formal NLI semantic entailment.
  - `/intelligence/gaps` surfaces explicit limitation/future-work text signals heuristically; it does not prove a research field is unexplored.
  - Current development mode binds FastAPI manually on `127.0.0.1:8765` with dev `CORS=["*"]` and in-process `BackgroundTasks` (Milestone 7 hardens this into a Tauri sidecar with dynamic port, per-launch bearer token, Windows DPAPI credential storage, and durable job queue).

---

## 11. Additional Documentation & Interview Guides

- [Interview Preparation Master Guide (Markdown)](docs/TVS_RiDE_Interview_Preparation_Master_Guide.md) · [Formatted PDF](TVS_RiDE_Interview_Master_Guide.pdf)
- [Live Interview Demo Runbook](docs/LIVE_DEMO_RUNBOOK.md)
- [Architecture Boundary Notes](docs/architecture.md) · [Roadmap](docs/roadmap.md) · [Milestones 3–6 Reference](docs/milestones-3-to-6.md)
- [Verification Report](docs/VERIFICATION_REPORT.md)
