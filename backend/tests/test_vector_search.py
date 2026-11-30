import numpy as np
from app.core.config import settings
from app.database.connection import initialize_database, get_connection
from app.vector_store.faiss_store import search_profile


def test_profile_search_returns_nearest_chunk(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "vectors.sqlite3"))
    monkeypatch.setattr(settings, "storage_path", str(tmp_path / "storage"))
    initialize_database()
    with get_connection() as db:
        db.execute("INSERT INTO embedding_profiles(id, provider, model, dimensions) VALUES ('local-test', 'local', 'test-model', 2)")
        db.execute("INSERT INTO document_chunks(id, chunk_index, content, source_label) VALUES ('chunk-a', 0, 'battery cooling', 'test.pdf page 1')")
        db.execute("INSERT INTO document_chunks(id, chunk_index, content, source_label) VALUES ('chunk-b', 1, 'image segmentation', 'test.pdf page 2')")
        db.execute("INSERT INTO chunk_embeddings(chunk_id, profile_id, vector) VALUES ('chunk-a', 'local-test', ?)", (np.array([1, 0], dtype=np.float32).tobytes(),))
        db.execute("INSERT INTO chunk_embeddings(chunk_id, profile_id, vector) VALUES ('chunk-b', 'local-test', ?)", (np.array([0, 1], dtype=np.float32).tobytes(),))
    hits = search_profile("local-test", np.array([0.99, 0.01], dtype=np.float32), 1)
    assert len(hits) == 1
    assert hits[0]["chunk_id"] == "chunk-a"
