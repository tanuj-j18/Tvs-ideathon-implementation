import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
from app.core.config import settings


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    db_path = Path(settings.database_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path, timeout=30)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA journal_mode = WAL")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database() -> None:
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    settings.faiss_dir.mkdir(parents=True, exist_ok=True)
    with get_connection() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS sources (
            id INTEGER PRIMARY KEY AUTOINCREMENT, source_type TEXT NOT NULL,
            display_name TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS papers (
            id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL,
            abstract TEXT, doi TEXT, publication_year INTEGER, authors TEXT,
            venue TEXT, landing_page_url TEXT, open_access_url TEXT,
            source_name TEXT, external_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_papers_doi_unique
            ON papers(doi) WHERE doi IS NOT NULL AND doi <> '';
        CREATE TABLE IF NOT EXISTS documents (
            id TEXT PRIMARY KEY, filename TEXT NOT NULL, stored_path TEXT NOT NULL,
            paper_id INTEGER REFERENCES papers(id) ON DELETE SET NULL,
            page_count INTEGER NOT NULL DEFAULT 0, extraction_method TEXT,
            status TEXT NOT NULL DEFAULT 'processing', error TEXT,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS document_chunks (
            id TEXT PRIMARY KEY, paper_id INTEGER REFERENCES papers(id) ON DELETE CASCADE,
            document_id TEXT REFERENCES documents(id) ON DELETE CASCADE,
            chunk_index INTEGER NOT NULL, page_number INTEGER, section TEXT,
            content TEXT NOT NULL, source_label TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_chunks_paper ON document_chunks(paper_id);
        CREATE INDEX IF NOT EXISTS idx_chunks_document ON document_chunks(document_id);
        CREATE TABLE IF NOT EXISTS embedding_profiles (
            id TEXT PRIMARY KEY, provider TEXT NOT NULL, model TEXT NOT NULL,
            dimensions INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(provider, model)
        );
        CREATE TABLE IF NOT EXISTS chunk_embeddings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chunk_id TEXT NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
            profile_id TEXT NOT NULL REFERENCES embedding_profiles(id) ON DELETE CASCADE,
            vector BLOB NOT NULL, UNIQUE(chunk_id, profile_id)
        );
        CREATE INDEX IF NOT EXISTS idx_embeddings_profile ON chunk_embeddings(profile_id);
        CREATE TABLE IF NOT EXISTS research_sessions (
            id TEXT PRIMARY KEY, query TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
            progress INTEGER NOT NULL DEFAULT 0, stage TEXT, error TEXT,
            result_json TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY, value TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS app_credentials (
            key TEXT PRIMARY KEY, value TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        """)
        # RiDE Milestones 3-6: additive, restart-safe schema migrations.
        db.executescript("""
        CREATE TABLE IF NOT EXISTS zotero_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT, library_type TEXT NOT NULL,
            library_id TEXT NOT NULL, item_key TEXT NOT NULL, item_version INTEGER,
            paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
            item_type TEXT, synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(library_type, library_id, item_key)
        );
        CREATE INDEX IF NOT EXISTS idx_zotero_paper ON zotero_items(paper_id);
        CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
            chunk_id UNINDEXED, content, source_label, tokenize='unicode61'
        );
        CREATE TABLE IF NOT EXISTS research_reports (
            id TEXT PRIMARY KEY, research_id TEXT REFERENCES research_sessions(id) ON DELETE CASCADE,
            title TEXT NOT NULL, report_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS source_sync_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT, source_name TEXT NOT NULL,
            status TEXT NOT NULL, items_seen INTEGER NOT NULL DEFAULT 0,
            error TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS paper_sources (
            id INTEGER PRIMARY KEY AUTOINCREMENT, paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
            source_name TEXT NOT NULL, external_id TEXT, source_url TEXT,
            UNIQUE(paper_id, source_name, external_id)
        );
        """)
        db.executescript("""
        CREATE TRIGGER IF NOT EXISTS chunks_fts_insert AFTER INSERT ON document_chunks BEGIN
          INSERT INTO chunks_fts(chunk_id,content,source_label) VALUES (new.id,new.content,new.source_label);
        END;
        CREATE TRIGGER IF NOT EXISTS chunks_fts_delete AFTER DELETE ON document_chunks BEGIN
          DELETE FROM chunks_fts WHERE chunk_id=old.id;
        END;
        CREATE TRIGGER IF NOT EXISTS chunks_fts_update AFTER UPDATE ON document_chunks BEGIN
          DELETE FROM chunks_fts WHERE chunk_id=old.id;
          INSERT INTO chunks_fts(chunk_id,content,source_label) VALUES (new.id,new.content,new.source_label);
        END;
        """)
        # Backfill FTS safely and idempotently.
        existing_fts = db.execute("SELECT count(*) FROM chunks_fts").fetchone()[0]
        if existing_fts == 0:
            db.execute("INSERT INTO chunks_fts(chunk_id,content,source_label) SELECT id,content,source_label FROM document_chunks")
        # Migrate the small starter schema without dropping existing data.
        columns = {row["name"] for row in db.execute("PRAGMA table_info(papers)")}
        additions = {
            "authors": "TEXT", "venue": "TEXT", "landing_page_url": "TEXT",
            "open_access_url": "TEXT", "source_name": "TEXT", "external_id": "TEXT"
        }
        for name, declaration in additions.items():
            if name not in columns:
                db.execute(f"ALTER TABLE papers ADD COLUMN {name} {declaration}")
        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_papers_external_unique ON papers(source_name, external_id) WHERE external_id IS NOT NULL AND length(external_id)>0")

        session_columns = {row["name"] for row in db.execute("PRAGMA table_info(research_sessions)")}
        session_additions = {
            "progress": "INTEGER NOT NULL DEFAULT 0",
            "stage": "TEXT",
            "error": "TEXT",
            "result_json": "TEXT",
            "updated_at": "TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP",
        }
        for name, declaration in session_additions.items():
            if name not in session_columns:
                db.execute(f"ALTER TABLE research_sessions ADD COLUMN {name} {declaration}")
