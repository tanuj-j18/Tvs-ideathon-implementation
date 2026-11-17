# Architecture — initial implementation boundary

```text
React + TypeScript UI
        │ HTTP (development: loopback)
        ▼
FastAPI local service
        │
        ├── SQLite metadata and job state
        ├── Zotero Local / Zotero Web adapters (planned)
        ├── Scopus / OpenAlex / Crossref / Semantic Scholar adapters (planned)
        ├── PDF extraction: PyMuPDF + Tesseract fallback (planned)
        ├── Embeddings: local + cloud profiles (planned)
        ├── FAISS vector indexes + SQLite FTS5 (planned)
        └── Hybrid retrieval + RAG + citation validation (planned)
```

## Key decisions
- Tauri v2 is the desktop container; React + TypeScript is the UI.
- FastAPI is a local service, not a remote server.
- SQLite owns canonical metadata and job state.
- FAISS will store vectors; indexes must be separated by embedding model/profile.
- PDF extraction uses PyMuPDF first and OCR only when extraction quality is inadequate.
- Cloud LLM and embedding calls require explicit privacy controls before user documents are transmitted.

## Production security work still required
1. Start the Python executable as a Tauri sidecar.
2. Bind only to `127.0.0.1` on a dynamically allocated port.
3. Generate a per-launch bearer token in the Rust host and pass it to the sidecar without writing it to disk.
4. Return the port/token to the frontend through a Tauri command, not a Vite environment variable.
5. Require the bearer token on every local API route except the minimum startup handshake.
6. Store third-party API credentials in the operating system credential store.
7. Review Tauri capabilities and CSP before packaging.
