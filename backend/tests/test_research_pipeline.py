import uuid
from app.core.config import settings
from app.database.connection import initialize_database, get_connection
from app.services import research as pipeline


def test_research_pipeline_persists_completed_result(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "pipeline.sqlite3"))
    monkeypatch.setattr(settings, "storage_path", str(tmp_path / "storage"))
    initialize_database()
    research_id = str(uuid.uuid4())
    with get_connection() as db:
        db.execute("INSERT INTO research_sessions(id, query, status, stage) VALUES (?, ?, 'queued', 'Queued')",
                   (research_id, "battery thermal management"))
    async def fake_search(query):
        return [{"title": "Thermal management study", "abstract": "A study of battery cooling."}]
    monkeypatch.setattr(pipeline, "search_works", fake_search)
    monkeypatch.setattr(pipeline, "_store_openalex_papers", lambda records: ([], 1))
    monkeypatch.setattr(pipeline, "hybrid_retrieve", lambda query, top_k: ([{
        "chunk_id": "c1", "content": "Battery cooling evidence.", "title": "Thermal management study",
        "source_label": "OpenAlex: Thermal management study", "paper_id": None,
        "document_id": None, "page_number": None, "rrf_score": 0.03,
    }], []))
    monkeypatch.setattr(pipeline, "synthesize", lambda query, evidence: (
        "Battery cooling is discussed in [S1].", "extractive_fallback", [],
        {"has_citations": True, "references_used": ["S1"], "unknown_references": [], "all_references_valid": True},
    ))
    pipeline.run_research(research_id, "battery thermal management")
    with get_connection() as db:
        row = db.execute("SELECT status, progress, result_json FROM research_sessions WHERE id=?", (research_id,)).fetchone()
    assert row["status"] == "completed"
    assert row["progress"] == 100
    assert '"evidence_count": 1' in row["result_json"]
