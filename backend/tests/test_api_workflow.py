import fitz
from fastapi.testclient import TestClient
from app.core.config import settings
from app.database.connection import get_connection
from app.main import app


def _pdf_bytes() -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Battery thermal management research evidence from a PDF document.")
    data = doc.tobytes()
    doc.close()
    return data


def test_pdf_upload_is_processed_and_indexed(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "api.sqlite3"))
    monkeypatch.setattr(settings, "storage_path", str(tmp_path / "storage"))
    monkeypatch.setattr("app.services.documents.index_chunks", lambda ids, texts: {"indexed": len(ids), "local": len(ids), "cloud": 0})
    with TestClient(app) as client:
        response = client.post("/api/v1/documents/upload", files={"file": ("paper.pdf", _pdf_bytes(), "application/pdf")})
        assert response.status_code == 202
        document_id = response.json()["document_id"]
        status = client.get(f"/api/v1/documents/{document_id}")
        assert status.status_code == 200
        assert status.json()["status"] == "ready"
        pdf_file = client.get(f"/api/v1/documents/{document_id}/file")
        assert pdf_file.status_code == 200 and pdf_file.content.startswith(b"%PDF")
        with get_connection() as db:
            count = db.execute("SELECT COUNT(*) FROM document_chunks WHERE document_id=?", (document_id,)).fetchone()[0]
        assert count >= 1
        deleted = client.delete(f"/api/v1/documents/{document_id}")
        assert deleted.status_code == 200
        assert deleted.json()["deleted"] == document_id
        assert client.get(f"/api/v1/documents/{document_id}").status_code == 404


def test_research_endpoint_queues_and_returns_status(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "research.sqlite3"))
    monkeypatch.setattr(settings, "storage_path", str(tmp_path / "storage"))
    def fake_research(research_id: str, query: str):
        with get_connection() as db:
            db.execute("UPDATE research_sessions SET status='completed', progress=100, stage='Test completed' WHERE id=?", (research_id,))
    monkeypatch.setattr("app.api.research.run_research", fake_research)
    with TestClient(app) as client:
        created = client.post("/api/v1/research", json={"query": "battery thermal management"})
        assert created.status_code == 202
        status = client.get(f"/api/v1/research/{created.json()['research_id']}")
        assert status.status_code == 200
        assert status.json()["status"] == "completed"
