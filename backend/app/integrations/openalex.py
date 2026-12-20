from typing import Any
import httpx
from app.core.config import settings

OPENALEX_WORKS = "https://api.openalex.org/works"


def reconstruct_abstract(inverted: dict[str, list[int]] | None) -> str | None:
    if not inverted:
        return None
    words: list[str] = []
    for token, positions in inverted.items():
        for position in positions:
            while len(words) <= position:
                words.append("")
            words[position] = token
    value = " ".join(word for word in words if word).strip()
    return value or None


async def search_works(query: str, per_page: int | None = None) -> list[dict[str, Any]]:
    params: dict[str, Any] = {
        "search": query,
        "per-page": min(max(per_page or settings.openalex_per_page, 1), 50),
        "sort": "relevance_score:desc",
        "select": "id,title,doi,publication_year,authorships,primary_location,open_access,abstract_inverted_index,cited_by_count",
    }
    if settings.openalex_api_key:
        params["api_key"] = settings.openalex_api_key
    if settings.openalex_mailto:
        params["mailto"] = settings.openalex_mailto
    headers = {"User-Agent": "TVS-RiDE-Research-Assistant/0.2 (mailto:%s)" % (settings.openalex_mailto or "not-configured")}
    async with httpx.AsyncClient(timeout=30, headers=headers) as client:
        response = await client.get(OPENALEX_WORKS, params=params)
        response.raise_for_status()
        payload = response.json()
    normalized = []
    for item in payload.get("results", []):
        authors = []
        for authorship in item.get("authorships", [])[:12]:
            name = (authorship.get("author") or {}).get("display_name")
            if name:
                authors.append(name)
        location = item.get("primary_location") or {}
        source = location.get("source") or {}
        oa = item.get("open_access") or {}
        raw_id = item.get("id")
        web_id = raw_id.replace("https://api.openalex.org/", "https://openalex.org/") if isinstance(raw_id, str) else None
        clean_doi = (item.get("doi") or "").replace("https://doi.org/", "").strip() or None
        landing = (
            (f"https://doi.org/{clean_doi}" if clean_doi else None)
            or location.get("landing_page_url")
            or oa.get("oa_url")
            or web_id
        )
        normalized.append({
            "external_id": raw_id,
            "title": item.get("title") or "Untitled paper",
            "abstract": reconstruct_abstract(item.get("abstract_inverted_index")),
            "doi": clean_doi,
            "publication_year": item.get("publication_year"),
            "authors": authors,
            "venue": source.get("display_name"),
            "landing_page_url": landing,
            "open_access_url": oa.get("oa_url"),
            "source_name": "openalex",
            "cited_by_count": item.get("cited_by_count", 0),
        })
    return normalized
