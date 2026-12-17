import asyncio
import re
import uuid
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from app.core.config import settings
from app.database.connection import get_connection
from app.embeddings.service import index_chunks
from app.ingestion.chunking import split_text
from app.integrations.scholarly import search_crossref, search_semantic_scholar, search_scopus
from app.integrations.openalex import search_works

router = APIRouter(prefix="/sources", tags=["sources"])


class SearchRequest(BaseModel):
    query: str = Field(min_length=3, max_length=500)
    limit: int = Field(default=10, ge=1, le=50)
    providers: list[str] = ["openalex", "crossref", "semantic_scholar"]


def _clean_abstract(text: str | None) -> str | None:
    if not text:
        return None
    cleaned = re.sub(r"<[^>]+>", " ", text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned or None


def persist(items):
    inserted = updated = 0
    new_chunk_ids: list[str] = []
    new_chunk_texts: list[str] = []
    with get_connection() as db:
        for p in items:
            abstract = _clean_abstract(p.get("abstract"))
            row = None
            if p.get("doi"):
                row = db.execute("SELECT id FROM papers WHERE lower(doi)=lower(?)", (p["doi"],)).fetchone()
            if row is None and p.get("source_name") and p.get("external_id"):
                row = db.execute(
                    "SELECT id FROM papers WHERE source_name=? AND external_id=?",
                    (p["source_name"], p["external_id"]),
                ).fetchone()
            if row is None:
                row = db.execute(
                    "SELECT id FROM papers WHERE lower(trim(title))=lower(trim(?)) AND coalesce(publication_year,0)=coalesce(?,0) LIMIT 1",
                    (p["title"], p.get("publication_year")),
                ).fetchone()
            if row:
                pid = row["id"]
                db.execute(
                    "UPDATE papers SET abstract=coalesce(?,abstract),publication_year=coalesce(?,publication_year),authors=coalesce(?,authors),venue=coalesce(?,venue),landing_page_url=coalesce(?,landing_page_url),open_access_url=coalesce(?,open_access_url) WHERE id=?",
                    (abstract, p.get("publication_year"), str(p.get("authors") or ""), p.get("venue"), p.get("landing_page_url"), p.get("open_access_url"), pid),
                )
                updated += 1
            else:
                cur = db.execute(
                    "INSERT INTO papers(title,abstract,doi,publication_year,authors,venue,landing_page_url,open_access_url,source_name,external_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
                    (p["title"], abstract, p.get("doi"), p.get("publication_year"), str(p.get("authors") or ""), p.get("venue"), p.get("landing_page_url"), p.get("open_access_url"), p.get("source_name"), p.get("external_id")),
                )
                pid = cur.lastrowid
                inserted += 1
            db.execute(
                "INSERT OR IGNORE INTO paper_sources(paper_id,source_name,external_id,source_url) VALUES(?,?,?,?)",
                (pid, p.get("source_name"), p.get("external_id"), p.get("landing_page_url")),
            )
            if abstract:
                has_chunk = db.execute("SELECT 1 FROM document_chunks WHERE paper_id=? LIMIT 1", (pid,)).fetchone()
                if not has_chunk:
                    source_prefix = (p.get("source_name") or "Scholarly").replace("_", " ").title()
                    for idx, content in enumerate(split_text(abstract)):
                        cid = str(uuid.uuid4())
                        db.execute(
                            "INSERT INTO document_chunks(id,paper_id,chunk_index,content,source_label) VALUES(?,?,?,?,?)",
                            (cid, pid, idx, content, f"{source_prefix}: {p['title']}"),
                        )
                        new_chunk_ids.append(cid)
                        new_chunk_texts.append(content)
    if new_chunk_ids:
        try:
            index_chunks(new_chunk_ids, new_chunk_texts)
        except Exception:
            pass
    return inserted, updated


@router.post("/search")
async def search_sources(payload: SearchRequest):
    funcs = {
        "openalex": search_works,
        "crossref": search_crossref,
        "semantic_scholar": search_semantic_scholar,
        "scopus": search_scopus,
    }
    invalid = set(payload.providers) - set(funcs)
    if invalid:
        raise HTTPException(400, detail=f"Unsupported providers: {', '.join(sorted(invalid))}")
    results = []
    warnings = []

    async def call(name):
        try:
            return name, await funcs[name](payload.query, payload.limit), None
        except Exception as e:
            return name, [], f"{name}: {type(e).__name__}: {str(e)[:240]}"

    fetched = await asyncio.gather(*(call(n) for n in payload.providers))
    for _name, items, warning in fetched:
        results.extend(items)
        if warning:
            warnings.append(warning)
    inserted, updated = persist(results)
    return {
        "query": payload.query,
        "providers": payload.providers,
        "results": results,
        "result_count": len(results),
        "unique_papers_saved": inserted,
        "matched_or_updated": updated,
        "warnings": warnings,
    }


@router.get("")
def list_sources():
    return {
        "sources": [
            {"id": "openalex", "configured": True},
            {"id": "crossref", "configured": True},
            {"id": "semantic_scholar", "configured": True},
            {"id": "scopus", "configured": bool(settings.scopus_api_key)},
        ]
    }
