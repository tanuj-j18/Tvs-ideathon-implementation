import json
import uuid
import asyncio
from app.database.connection import get_connection
from app.integrations.openalex import search_works
from app.ingestion.chunking import split_text
from app.embeddings.service import index_chunks
from app.retrieval.hybrid import hybrid_retrieve
from app.rag.synthesis import synthesize
from app.core.config import settings


def _set_job(job_id: str, status: str, progress: int, stage: str, error: str | None = None,
             result: dict | None = None) -> None:
    with get_connection() as db:
        db.execute("""UPDATE research_sessions SET status=?, progress=?, stage=?, error=?,
                      result_json=COALESCE(?, result_json), updated_at=CURRENT_TIMESTAMP WHERE id=?""",
                   (status, progress, stage, error, json.dumps(result) if result is not None else None, job_id))


def _store_openalex_papers(records: list[dict]) -> tuple[list[str], int]:
    chunk_ids: list[str] = []
    papers_added = 0
    with get_connection() as db:
        for paper in records:
            existing = None
            if paper.get("doi"):
                existing = db.execute("SELECT id FROM papers WHERE doi=?", (paper["doi"],)).fetchone()
            if existing is None and paper.get("external_id"):
                existing = db.execute("SELECT id FROM papers WHERE source_name=? AND external_id=?",
                                      ("openalex", paper["external_id"])).fetchone()
            if existing:
                paper_id = existing["id"]
                db.execute("""UPDATE papers SET title=?, abstract=COALESCE(?, abstract),
                              publication_year=COALESCE(?, publication_year), authors=COALESCE(?, authors),
                              venue=COALESCE(?, venue), landing_page_url=COALESCE(?, landing_page_url),
                              open_access_url=COALESCE(?, open_access_url) WHERE id=?""",
                           (paper["title"], paper.get("abstract"), paper.get("publication_year"),
                            json.dumps(paper.get("authors", [])), paper.get("venue"),
                            paper.get("landing_page_url"), paper.get("open_access_url"), paper_id))
            else:
                cursor = db.execute("""INSERT INTO papers(title, abstract, doi, publication_year, authors,
                              venue, landing_page_url, open_access_url, source_name, external_id)
                              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'openalex', ?)""",
                           (paper["title"], paper.get("abstract"), paper.get("doi"),
                            paper.get("publication_year"), json.dumps(paper.get("authors", [])),
                            paper.get("venue"), paper.get("landing_page_url"),
                            paper.get("open_access_url"), paper.get("external_id")))
                paper_id = cursor.lastrowid
                papers_added += 1
            if paper.get("abstract"):
                exists_chunk = db.execute("SELECT 1 FROM document_chunks WHERE paper_id=? LIMIT 1", (paper_id,)).fetchone()
                if not exists_chunk:
                    for index, content in enumerate(split_text(paper["abstract"])):
                        chunk_id = str(uuid.uuid4())
                        db.execute("""INSERT INTO document_chunks(id, paper_id, chunk_index, content, source_label)
                                      VALUES (?, ?, ?, ?, ?)""",
                                   (chunk_id, paper_id, index, content, f"OpenAlex: {paper['title']}"))
                        chunk_ids.append(chunk_id)
    return chunk_ids, papers_added


def _get_top_k() -> int:
    with get_connection() as db:
        row = db.execute("SELECT value FROM app_settings WHERE key='default_top_k'").fetchone()
    if row:
        try:
            val = int(json.loads(row["value"]))
            return max(2, min(val, 20))
        except Exception:
            pass
    return settings.retrieval_top_k


def run_research(job_id: str, query: str, providers: list[str] | None = None) -> None:
    try:
        active_providers = [p for p in (providers or ["openalex"]) if p in {"openalex", "crossref", "semantic_scholar", "scopus"}]
        if not active_providers:
            active_providers = ["openalex"]
        _set_job(job_id, "running", 8, f"Searching {', '.join(p.replace('_', ' ').title() for p in active_providers)}")
        source_warnings: list[str] = []
        records: list[dict] = []

        # Always support default OpenAlex path (keeps existing pipeline tests & fast local discovery intact)
        if active_providers == ["openalex"]:
            try:
                records = asyncio.run(search_works(query))
            except Exception as exc:
                records = []
                source_warnings.append(f"OpenAlex search failed; continuing with your indexed library: {exc}")
            _set_job(job_id, "running", 28, f"Processing {len(records)} scholarly records")
            new_chunk_ids, papers_added = _store_openalex_papers(records)
            if new_chunk_ids:
                _set_job(job_id, "running", 45, "Embedding newly discovered abstracts")
                try:
                    index_chunks(new_chunk_ids, _get_chunk_texts(new_chunk_ids))
                except Exception as exc:
                    source_warnings.append(f"Could not embed newly discovered abstracts: {exc}")
        else:
            from app.api.sources import SearchRequest, search_sources
            try:
                multi = asyncio.run(search_sources(SearchRequest(query=query, providers=active_providers, limit=10)))
                records = multi["results"]
                papers_added = multi["unique_papers_saved"]
                source_warnings.extend(multi.get("warnings", []))
            except Exception as exc:
                records = []
                papers_added = 0
                source_warnings.append(f"Multi-source discovery failed; continuing with indexed library: {exc}")
            _set_job(job_id, "running", 45, f"Indexed {len(records)} scholarly records")

        _set_job(job_id, "running", 65, "Retrieving evidence from indexed papers and PDFs")
        evidence, retrieval_warnings = hybrid_retrieve(query, _get_top_k())

        # Enrich evidence items with real browser-safe DOI/URL before citation validation & synthesis
        enriched_evidence = []
        for item in evidence:
            doi = item.get("doi") or _paper_doi(item.get("paper_id"))
            raw_url = item.get("url") or item.get("landing_page_url") or item.get("open_access_url") or _paper_url(item.get("paper_id"))
            url = _resolve_browser_url(raw_url, item.get("open_access_url"), doi)
            enriched_evidence.append({**item, "doi": doi, "url": url})

        _set_job(job_id, "running", 85, "Preparing citation-verified response")
        answer, synthesis_mode, synthesis_warnings, citation_validation = synthesize(query, enriched_evidence)
        sources = []
        for i, item in enumerate(enriched_evidence, start=1):
            doi = item.get("doi")
            url = item.get("url")
            doc_id = item.get("document_id")
            v_type = (
                "verified_doi" if doi else
                "verified_local_pdf" if doc_id else
                "verified_url" if url else
                "indexed_record"
            )
            sources.append({
                "label": f"S{i}", "title": item.get("title") or item.get("source_label"),
                "source": item.get("source_label"), "content": item.get("content"),
                "page_number": item.get("page_number"), "doi": doi,
                "url": url, "score": item.get("rrf_score", item.get("score")),
                "paper_id": item.get("paper_id"), "document_id": doc_id,
                "verification_type": v_type,
            })
        result = {
            "query": query, "answer": answer, "synthesis_mode": synthesis_mode,
            "providers_used": active_providers,
            "papers_found": len(records), "papers_added": papers_added,
            "evidence_count": len(sources), "sources": sources,
            "warnings": source_warnings + retrieval_warnings + synthesis_warnings,
            "citation_validation": citation_validation,
        }
        _set_job(job_id, "completed", 100, "Research completed", result=result)
    except Exception as exc:
        _set_job(job_id, "failed", 100, "Research failed", error=str(exc))


def _get_chunk_texts(chunk_ids: list[str]) -> list[str]:
    if not chunk_ids:
        return []
    placeholders = ",".join("?" for _ in chunk_ids)
    with get_connection() as db:
        rows = db.execute(f"SELECT id, content FROM document_chunks WHERE id IN ({placeholders})", chunk_ids).fetchall()
    lookup = {row["id"]: row["content"] for row in rows}
    return [lookup[chunk_id] for chunk_id in chunk_ids]


def _paper_doi(paper_id):
    if not paper_id:
        return None
    with get_connection() as db:
        row = db.execute("SELECT doi FROM papers WHERE id=?", (paper_id,)).fetchone()
    return row["doi"] if row else None


def _resolve_browser_url(url: str | None, open_access_url: str | None, doi: str | None) -> str | None:
    clean_doi = (doi or "").replace("https://doi.org/", "").replace("http://doi.org/", "").strip()
    candidates = [url, open_access_url]
    for cand in candidates:
        if not cand or not isinstance(cand, str):
            continue
        c = cand.strip()
        if not c:
            continue
        if c.startswith("https://api.elsevier.com/") or c.startswith("http://api.elsevier.com/"):
            continue
        if c.startswith("https://api.openalex.org/"):
            return f"https://doi.org/{clean_doi}" if clean_doi else c.replace("https://api.openalex.org/", "https://openalex.org/")
        return c
    return f"https://doi.org/{clean_doi}" if clean_doi else None


def _paper_url(paper_id):
    if not paper_id:
        return None
    with get_connection() as db:
        row = db.execute("SELECT landing_page_url, open_access_url, doi FROM papers WHERE id=?", (paper_id,)).fetchone()
    if not row:
        return None
    return _resolve_browser_url(row["landing_page_url"], row["open_access_url"], row["doi"])
