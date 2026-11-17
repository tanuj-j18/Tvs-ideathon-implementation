# Implementation roadmap

1. **Foundation — implemented:** Tauri v2 shell, React + TypeScript, FastAPI, SQLite bootstrap, health check.
2. **First research vertical slice — implemented:** OpenAlex search, PDF import, PyMuPDF extraction, Tesseract fallback, chunking, local FastEmbed and optional cloud embeddings, FAISS profile search, RRF, cloud LLM synthesis, citation reference integrity checks, evidence UI.
3. **Personal library — next:** Zotero Local API and Zotero Web API sync, canonical paper identity, collections, attachment download/import, duplicate reconciliation.
4. **External sources:** Scopus, Crossref, Semantic Scholar, internet search, quotas and retries.
5. **Retrieval quality:** SQLite FTS5 lexical retrieval + FAISS semantic retrieval, RRF across lexical/semantic rankings, optional reranking, richer citation verification, evaluation dataset.
6. **Research output:** history, evidence tables, comparison matrices, research-gap analysis, PDF/DOCX export.
7. **Release hardening:** secure Tauri sidecar (dynamic port + per-launch token), OS credential store, durable worker queue, privacy/consent UX, installer, security and evaluation suite.
