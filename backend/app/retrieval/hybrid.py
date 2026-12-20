import re
from app.database.connection import get_connection
from app.embeddings.service import embed_query_for_profile
from app.vector_store.faiss_store import search_profile


def _keyword_hits(query: str, top_k: int) -> list[dict]:
    terms = [term for term in re.findall(r"[\w-]+", query) if len(term) > 1]
    if not terms:
        return []
    match = " AND ".join('"' + term.replace('"', '') + '"' for term in terms)
    with get_connection() as db:
        try:
            rows = db.execute(
                """SELECT c.id AS chunk_id,c.content,c.source_label,c.paper_id,c.document_id,
                          c.page_number,p.title,p.doi,p.landing_page_url,p.open_access_url,
                          bm25(chunks_fts) AS keyword_rank
                   FROM chunks_fts f JOIN document_chunks c ON c.id=f.chunk_id
                   LEFT JOIN papers p ON p.id=c.paper_id
                   WHERE chunks_fts MATCH ? ORDER BY keyword_rank LIMIT ?""",
                (match, top_k),
            ).fetchall()
        except Exception:
            return []
    return [dict(row) for row in rows]


def hybrid_retrieve(query: str, top_k: int = 8) -> tuple[list[dict], list[str]]:
    """Fuse independent vector-profile and FTS5 rankings using RRF.

    Raw scores from different embedding models are never compared directly.
    Keyword matching is an additional ranking signal, not a substitute for
    reading and validating the underlying paper.
    """
    warnings: list[str] = []
    with get_connection() as db:
        profiles = db.execute("SELECT id, provider, model FROM embedding_profiles").fetchall()
    ranked_lists: list[list[dict]] = []
    keyword = _keyword_hits(query, top_k)
    if keyword:
        ranked_lists.append(keyword)
    for profile in profiles:
        try:
            vector = embed_query_for_profile(query, profile["provider"], profile["model"])
            ranked_lists.append(search_profile(profile["id"], vector, top_k))
        except Exception as exc:
            warnings.append(f"{profile['provider']} retrieval unavailable: {type(exc).__name__}")
    fused: dict[str, dict] = {}
    for hits in ranked_lists:
        for rank, hit in enumerate(hits, start=1):
            key = hit["chunk_id"]
            if key not in fused:
                fused[key] = {**hit, "rrf_score": 0.0}
            fused[key]["rrf_score"] += 1.0 / (60 + rank)
    results = sorted(fused.values(), key=lambda item: item["rrf_score"], reverse=True)
    if not ranked_lists:
        warnings.append("No keyword or vector index returned results.")
    return results[:top_k], warnings
