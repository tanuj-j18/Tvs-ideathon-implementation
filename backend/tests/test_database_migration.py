import sqlite3
from app.core.config import settings
from app.database.connection import initialize_database, get_connection


def test_migrates_starter_papers_table_without_dropping_rows(tmp_path, monkeypatch):
    database = tmp_path / "legacy.sqlite3"
    with sqlite3.connect(database) as db:
        db.execute("CREATE TABLE papers (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, abstract TEXT, doi TEXT, publication_year INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP)")
        db.execute("INSERT INTO papers(title) VALUES ('Existing starter paper')")
    monkeypatch.setattr(settings, "database_path", str(database))
    monkeypatch.setattr(settings, "storage_path", str(tmp_path / "storage"))

    initialize_database()
    with get_connection() as db:
        names = {row["name"] for row in db.execute("PRAGMA table_info(papers)")}
        row = db.execute("SELECT title FROM papers WHERE id=1").fetchone()
    assert {"authors", "venue", "source_name", "external_id"}.issubset(names)
    assert row["title"] == "Existing starter paper"
