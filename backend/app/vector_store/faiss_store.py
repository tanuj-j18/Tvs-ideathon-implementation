from pathlib import Path
import numpy as np
from app.core.config import settings
from app.database.connection import get_connection


def search_profile(profile_id: str, query_vector: np.ndarray, top_k: int) -> list[dict]:
    """Search a profile-specific cosine index. FAISS is used when installed;
    a NumPy exact-search fallback keeps development usable on unsupported OS wheels."""
    with get_connection() as db:
        rows = db.execute("""SELECT ce.id AS vector_id, ce.vector, dc.id AS chunk_id,
                            dc.content, dc.page_number, dc.section, dc.source_label,
                            dc.paper_id, dc.document_id, p.title, p.doi,
                            p.landing_page_url, p.open_access_url
                            FROM chunk_embeddings ce
                            JOIN document_chunks dc ON dc.id=ce.chunk_id
                            LEFT JOIN papers p ON p.id=dc.paper_id
                            WHERE ce.profile_id=?""", (profile_id,)).fetchall()
    if not rows:
        return []
    matrix = np.vstack([np.frombuffer(row["vector"], dtype=np.float32) for row in rows])
    query = np.asarray(query_vector, dtype=np.float32).reshape(1, -1)
    if matrix.shape[1] != query.shape[1]:
        return []
    try:
        import faiss
        index = faiss.IndexIDMap2(faiss.IndexFlatIP(matrix.shape[1]))
        ids = np.asarray([row["vector_id"] for row in rows], dtype=np.int64)
        index.add_with_ids(matrix, ids)
        scores, result_ids = index.search(query, min(top_k, len(rows)))
        by_id = {row["vector_id"]: row for row in rows}
        hits = []
        for score, vector_id in zip(scores[0], result_ids[0]):
            if vector_id >= 0:
                hit = dict(by_id[int(vector_id)])
                hit["score"] = float(score)
                hits.append(hit)
        # Persist a reproducible profile index snapshot; a failed write must
        # not discard valid in-memory search results.
        try:
            settings.faiss_dir.mkdir(parents=True, exist_ok=True)
            faiss.write_index(index, str(Path(settings.faiss_dir) / f"{profile_id}.index"))
        except OSError:
            pass
        return hits
    except Exception:
        # NumPy exact cosine search is a safe fallback on unsupported or broken
        # FAISS binary installations; the health endpoint exposes FAISS status.
        scores = matrix @ query[0]
        order = np.argsort(scores)[::-1][:top_k]
        hits = []
        for idx in order:
            hit = dict(rows[int(idx)])
            hit["score"] = float(scores[int(idx)])
            hits.append(hit)
        return hits
