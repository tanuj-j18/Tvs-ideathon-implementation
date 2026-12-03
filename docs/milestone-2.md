# Milestone 2 — First working research engine

## Implemented workflow

1. `POST /api/v1/research` creates a research session and queues a background task.
2. OpenAlex Works API searches scholarly records and normalizes title, abstract, DOI, authors, venue, year and URLs.
3. Abstracts are stored as paper-linked chunks. Uploaded PDFs are stored locally, extracted with PyMuPDF, and OCR is attempted page-by-page only when selectable text is missing/very short.
4. Text is chunked with overlap. Local FastEmbed vectors and optional OpenAI cloud vectors are stored in SQLite as separate embedding profiles.
5. Each profile is searched independently using cosine similarity (normalized inner product). FAISS `IndexFlatIP` is used when installed; NumPy exact cosine search is a development fallback.
6. Reciprocal Rank Fusion (RRF) combines the independent profile rankings.
7. The cloud LLM synthesizes only retrieved evidence and is instructed to cite `[S1]`-style references. If no cloud key is configured or the LLM call fails, the application displays labeled evidence excerpts rather than inventing a generated conclusion.
8. Citation reference IDs are checked against the retrieved source IDs. This validates reference integrity, not whether a cited passage semantically entails every claim.

## Backend endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/health` | Service, capability and local-library status |
| POST | `/api/v1/documents/upload` | Upload and queue a PDF |
| GET | `/api/v1/documents` | List indexed documents |
| GET | `/api/v1/documents/{id}` | Read document processing status |
| POST | `/api/v1/research` | Start a research job (202 Accepted) |
| GET | `/api/v1/research/{id}` | Poll progress and retrieve completed answer |

## Configuration

Copy `backend/.env.example` to `backend/.env`. Configure:

- `OPENALEX_API_KEY` if your OpenAlex access requires a key; `OPENALEX_MAILTO` is recommended for polite API identification.
- `OPENAI_API_KEY` to enable cloud embeddings and LLM synthesis.
- `OPENAI_CHAT_MODEL` and `OPENAI_EMBEDDING_MODEL` to select models available to your account.
- `TESSERACT_CMD` if Tesseract is installed but not on PATH. Tesseract is an external executable; installing the Python `pytesseract` package alone does not install it.

The first local embedding call downloads the configured FastEmbed model. Plan for network access and disk space on first run. Cloud embeddings and cloud synthesis send retrieved text to the configured provider; obtain user consent before using confidential documents.

## Windows setup/update

From `backend` in PowerShell:

```powershell
# Activate the same virtual environment used by your running backend
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env   # only if .env does not already exist
uvicorn app.main:app --host 127.0.0.1 --port 8765 --reload
```

In a second terminal:

```powershell
cd desktop
npm install
npm run tauri dev
```

If the backend was already running, stop it with Ctrl+C before updating dependencies or restarting it. Existing SQLite data is migrated in place; do not delete `backend/data` or `backend/storage`.

## OCR installation (optional)

Install the Tesseract OCR Windows executable separately. Then set its full path in `backend/.env`, for example:

```dotenv
TESSERACT_CMD=C:\\Program Files\\Tesseract-OCR\\tesseract.exe
```

Selectable-text PDFs do not require Tesseract.

## Important limitations in this milestone

- OpenAlex is the only external scholarly search connector in this vertical slice. Zotero and Scopus remain later milestones.
- OpenAlex abstracts are indexed; the application does not automatically download every open-access full-text PDF. Upload PDFs manually for full-text retrieval.
- A paper with no abstract and no uploaded PDF has metadata only and cannot contribute passage-level evidence.
- The OCR fallback extracts text but does not perform layout/table reconstruction or validate OCR confidence yet.
- FAISS currently builds a profile-specific exact inner-product index from the SQLite vectors for each query and writes a snapshot. Incremental in-memory index caching is a later optimization.
- Citation validation checks that reference labels exist in the retrieved evidence set; it does not prove semantic entailment.
- Background jobs are in-process and are not durable across an application crash. A persistent worker queue and production Tauri sidecar authentication are later hardening tasks.
- The backend is a local development service. Before distribution, finish the dynamic-port/per-launch-token handshake, OS secret storage, stricter CSP, packaging, and privacy/consent UX.
