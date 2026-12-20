"""Zotero Local API and Web API integration for RiDE Milestone 3."""
from __future__ import annotations
import httpx
from app.core.config import settings
from app.database.connection import get_connection

LOCAL_BASE = "http://127.0.0.1:23119/api"
WEB_BASE = "https://api.zotero.org"
TIMEOUT = httpx.Timeout(15.0, connect=4.0)


def _normalise(item: dict, library_type: str, library_id: str) -> dict | None:
    data = item.get("data") or item
    title = (data.get("title") or "").strip()
    if not title or data.get("itemType") in {"attachment", "note", "annotation"}:
        return None
    creators = data.get("creators") or []
    authors = "; ".join(
        " ".join(filter(None, [c.get("firstName", "").strip(), c.get("lastName", "").strip()])).strip()
        or c.get("name", "") for c in creators
    )
    year_text = (data.get("date") or "")[:4]
    try:
        year = int(year_text) if year_text.isdigit() else None
    except ValueError:
        year = None
    return {
        "key": item.get("key") or data.get("key"),
        "version": item.get("version") or data.get("version"),
        "title": title,
        "abstract": data.get("abstractNote") or None,
        "doi": (data.get("DOI") or "").strip().lower() or None,
        "year": year,
        "authors": authors or None,
        "venue": data.get("publicationTitle") or data.get("proceedingsTitle") or None,
        "url": data.get("url") or None,
        "library_type": library_type,
        "library_id": str(library_id),
        "item_type": data.get("itemType") or "unknown",
    }


def _fetch_local(limit: int = 1000) -> list[dict]:
    items: list[dict] = []
    with httpx.Client(timeout=TIMEOUT) as client:
        start = 0
        while start < limit:
            size = min(100, limit - start)
            response = client.get(f"{LOCAL_BASE}/users/0/items", params={"format": "json", "limit": size, "start": start})
            response.raise_for_status()
            batch = response.json()
            if not isinstance(batch, list) or not batch:
                break
            items.extend(batch)
            if len(batch) < size:
                break
            start += len(batch)
    return items


def _fetch_web(limit: int = 1000) -> list[dict]:
    if not settings.zotero_api_key or not settings.zotero_user_id:
        raise ValueError("Set ZOTERO_API_KEY and ZOTERO_USER_ID in backend/.env to use Zotero Web API")
    headers = {"Zotero-API-Key": settings.zotero_api_key, "Zotero-API-Version": "3"}
    items: list[dict] = []
    with httpx.Client(timeout=TIMEOUT, headers=headers) as client:
        start = 0
        while start < limit:
            size = min(100, limit - start)
            response = client.get(f"{WEB_BASE}/users/{settings.zotero_user_id}/items", params={"format": "json", "limit": size, "start": start})
            response.raise_for_status()
            batch = response.json()
            if not isinstance(batch, list) or not batch:
                break
            items.extend(batch)
            if len(batch) < size:
                break
            start += len(batch)
    return items


def connection_status() -> dict:
    local = {"configured": True, "connected": False, "message": "Zotero desktop is not reachable"}
    try:
        with httpx.Client(timeout=TIMEOUT) as client:
            response = client.get(f"{LOCAL_BASE}/users/0/items", params={"format": "json", "limit": 1})
            response.raise_for_status()
        local.update(connected=True, message="Zotero desktop API is reachable")
    except Exception as exc:
        local["message"] = f"Zotero desktop unavailable: {type(exc).__name__}"
    web = {
        "configured": bool(settings.zotero_api_key and settings.zotero_user_id),
        "connected": False,
        "message": "Set Zotero Web API credentials in backend/.env",
    }
    if web["configured"]:
        try:
            with httpx.Client(timeout=TIMEOUT, headers={"Zotero-API-Key": settings.zotero_api_key, "Zotero-API-Version": "3"}) as client:
                response = client.get(f"{WEB_BASE}/users/{settings.zotero_user_id}/items", params={"format": "json", "limit": 1})
                response.raise_for_status()
            web.update(connected=True, message="Zotero Web API credentials are valid")
        except Exception as exc:
            web["message"] = f"Zotero Web API check failed: {type(exc).__name__}"
    return {"local": local, "web": web}


def sync_library(library: str = "local", limit: int = 1000) -> dict:
    if library not in {"local", "web"}:
        raise ValueError("library must be 'local' or 'web'")
    raw = _fetch_local(limit) if library == "local" else _fetch_web(limit)
    normalized = [p for item in raw if (p := _normalise(item, library, "0" if library == "local" else settings.zotero_user_id))]
    inserted = updated = skipped = 0
    with get_connection() as db:
        db.execute("INSERT OR IGNORE INTO sources(source_type, display_name, enabled) VALUES (?, ?, 1)",
                   (f"zotero_{library}", f"Zotero ({'Desktop' if library == 'local' else 'Web'})"))
        for paper in normalized:
            existing = None
            if paper["doi"]:
                existing = db.execute("SELECT id FROM papers WHERE lower(doi)=lower(?) LIMIT 1", (paper["doi"],)).fetchone()
            if existing is None:
                existing = db.execute("SELECT id FROM papers WHERE lower(title)=lower(?) AND coalesce(publication_year,0)=coalesce(?,0) LIMIT 1",
                                      (paper["title"], paper["year"])).fetchone()
            if existing:
                paper_id = existing["id"]
                db.execute("UPDATE papers SET abstract=coalesce(?,abstract), doi=coalesce(doi,?), publication_year=coalesce(publication_year,?), authors=coalesce(?,authors), venue=coalesce(?,venue), landing_page_url=coalesce(?,landing_page_url) WHERE id=?",
                           (paper["abstract"], paper["doi"], paper["year"], paper["authors"], paper["venue"], paper["url"], paper_id))
                updated += 1
            else:
                cur = db.execute("INSERT INTO papers(title,abstract,doi,publication_year,authors,venue,landing_page_url,source_name,external_id) VALUES (?,?,?,?,?,?,?,?,?)",
                                 (paper["title"],paper["abstract"],paper["doi"],paper["year"],paper["authors"],paper["venue"],paper["url"],f"zotero_{library}",paper["key"]))
                paper_id = cur.lastrowid
                inserted += 1
            db.execute("INSERT INTO zotero_items(library_type,library_id,item_key,item_version,paper_id,item_type) VALUES (?,?,?,?,?,?) ON CONFLICT(library_type,library_id,item_key) DO UPDATE SET item_version=excluded.item_version,paper_id=excluded.paper_id,item_type=excluded.item_type",
                       (library,paper["library_id"],paper["key"],paper["version"],paper_id,paper["item_type"]))
        skipped = len(raw) - len(normalized)
    return {"library": library, "items_seen": len(raw), "papers_processed": len(normalized), "inserted": inserted, "matched_or_updated": updated, "non_paper_items_skipped": skipped}


def list_zotero_papers(limit: int = 100) -> list[dict]:
    with get_connection() as db:
        rows = db.execute("""SELECT p.id,p.title,p.abstract,p.doi,p.publication_year,p.authors,p.venue,
                            COALESCE(NULLIF(p.landing_page_url,''), NULLIF(p.open_access_url,''),
                                     CASE WHEN p.doi IS NOT NULL AND p.doi <> '' THEN 'https://doi.org/' || p.doi ELSE NULL END) AS landing_page_url,
                            p.open_access_url, z.library_type,z.item_key,z.item_type,z.item_version
                            FROM zotero_items z JOIN papers p ON p.id=z.paper_id
                            ORDER BY p.title COLLATE NOCASE LIMIT ?""", (limit,)).fetchall()
    return [dict(row) for row in rows]


def _download_zotero_file(client: httpx.Client, url: str) -> httpx.Response:
    """Fetch a Zotero attachment file, following S3 redirects without leaking Zotero-API-Key."""
    response = client.get(url, follow_redirects=False)
    if response.status_code in (301, 302, 303, 307, 308):
        redirect_url = response.headers.get("location")
        if not redirect_url:
            raise ValueError("Zotero redirect missing Location header")
        with httpx.Client(timeout=httpx.Timeout(60.0, connect=8.0), follow_redirects=True) as dl_client:
            response = dl_client.get(redirect_url)
    response.raise_for_status()
    return response


def sync_pdf_attachments(library: str = "local", limit: int = 1000) -> dict:
    """Download available PDF attachments from Zotero into RiDE's normal ingest queue.

    Zotero attachment files are fetched only when the source returns a PDF.
    Existing filenames are not trusted; bytes are checked for the PDF signature.
    """
    from pathlib import Path
    import uuid
    from app.core.config import settings
    from app.database.connection import get_connection
    if library not in {"local", "web"}:
        raise ValueError("library must be 'local' or 'web'")
    if library == "web" and not (settings.zotero_api_key and settings.zotero_user_id):
        raise ValueError("Set ZOTERO_API_KEY and ZOTERO_USER_ID to sync Web API attachments")
    base = LOCAL_BASE if library == "local" else WEB_BASE
    headers = {} if library == "local" else {"Zotero-API-Key": settings.zotero_api_key, "Zotero-API-Version": "3"}
    library_path = "/users/0" if library == "local" else f"/users/{settings.zotero_user_id}"
    queued = skipped = failed = 0
    queued_ids: list[str] = []
    with httpx.Client(timeout=httpx.Timeout(60.0, connect=8.0), headers=headers) as client:
        start = 0
        while start < limit:
            size = min(100, limit - start)
            response = client.get(f"{base}{library_path}/items", params={"format": "json", "limit": size, "start": start, "itemType": "attachment"})
            response.raise_for_status()
            batch = response.json()
            if not batch:
                break
            for item in batch:
                data = item.get("data") or item
                key = item.get("key") or data.get("key")
                raw_filename = (data.get("filename") or "").strip()
                content_type = (data.get("contentType") or "").lower()
                is_pdf = content_type in {"application/pdf", "application/x-pdf"} or raw_filename.lower().endswith(".pdf")
                if not key or not is_pdf:
                    skipped += 1
                    continue
                clean_name = Path((raw_filename or f"{key}.pdf").replace("\\", "/")).name or f"{key}.pdf"
                if not clean_name.lower().endswith(".pdf"):
                    clean_name = f"{clean_name}.pdf"
                parent_key = data.get("parentItem")
                with get_connection() as db:
                    exists = db.execute("SELECT 1 FROM documents WHERE filename=? AND status IN ('queued','processing','ready')", (clean_name,)).fetchone()
                if exists:
                    skipped += 1
                    continue
                try:
                    file_response = _download_zotero_file(client, f"{base}{library_path}/items/{key}/file")
                    content = file_response.content
                    if not content.startswith(b"%PDF"):
                        failed += 1
                        continue
                    doc_id = str(uuid.uuid4())
                    target = settings.upload_dir / f"{doc_id}.pdf"
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(content)
                    with get_connection() as db:
                        paper_row = db.execute("SELECT paper_id FROM zotero_items WHERE library_type=? AND item_key=?", (library, parent_key)).fetchone() if parent_key else None
                        db.execute("INSERT INTO documents(id,filename,stored_path,paper_id,status) VALUES(?,?,?,?,'queued')", (doc_id, clean_name, str(target), paper_row["paper_id"] if paper_row else None))
                    queued += 1
                    queued_ids.append(doc_id)
                except Exception:
                    failed += 1
            if len(batch) < size:
                break
            start += len(batch)
    return {"library": library, "pdfs_queued": queued, "skipped": skipped, "failed": failed, "document_ids": queued_ids}
