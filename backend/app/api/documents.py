import uuid
from pathlib import Path
from fastapi import APIRouter, BackgroundTasks, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from app.core.config import settings
from app.database.connection import get_connection
from app.services.documents import process_document

router = APIRouter(tags=["documents"])

@router.post("/documents/upload", status_code=202)
async def upload_document(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    if not file.filename or Path(file.filename).suffix.lower() != ".pdf":
        raise HTTPException(status_code=400, detail="Only PDF files are supported")
    contents = await file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    if len(contents) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"PDF exceeds the {settings.max_upload_mb} MB upload limit")
    if not contents.startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="The uploaded file does not have a valid PDF header")
    document_id = str(uuid.uuid4())
    safe_name = Path(file.filename.replace("\\", "/")).name.replace("\x00", "")
    target = settings.upload_dir / f"{document_id}.pdf"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(contents)
    with get_connection() as db:
        db.execute("INSERT INTO documents(id, filename, stored_path, status) VALUES (?, ?, ?, 'queued')",
                   (document_id, safe_name, str(target)))
    background_tasks.add_task(process_document, document_id)
    return {"document_id": document_id, "filename": safe_name, "status": "queued"}

@router.get("/documents")
def list_documents():
    with get_connection() as db:
        rows = db.execute("""SELECT id, filename, page_count, extraction_method, status, error, created_at
                              FROM documents ORDER BY created_at DESC""").fetchall()
    return {"documents": [dict(row) for row in rows]}

@router.get("/documents/{document_id}")
def get_document(document_id: str):
    with get_connection() as db:
        row = db.execute("SELECT id, filename, page_count, extraction_method, status, error, created_at FROM documents WHERE id=?",
                         (document_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Document not found")
    return dict(row)


@router.get("/documents/{document_id}/file")
def get_document_file(document_id: str):
    with get_connection() as db:
        row = db.execute("SELECT filename, stored_path FROM documents WHERE id=?", (document_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Document not found")
    file_path = Path(row["stored_path"])
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Stored PDF file is missing on disk")
    return FileResponse(path=str(file_path), media_type="application/pdf", filename=row["filename"])


@router.delete("/documents/{document_id}")
def delete_document(document_id: str):
    with get_connection() as db:
        row = db.execute("SELECT id, filename, stored_path FROM documents WHERE id=?", (document_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Document not found")
        db.execute("DELETE FROM documents WHERE id=?", (document_id,))
    try:
        Path(row["stored_path"]).unlink(missing_ok=True)
    except OSError:
        pass
    return {"deleted": document_id, "filename": row["filename"]}


@router.get("/papers")
def list_papers(q: str | None = None, limit: int = 100):
    bounded_limit = max(1, min(limit, 500))
    search_term = f"%{q.strip()}%" if q and q.strip() else None
    with get_connection() as db:
        if search_term:
            rows = db.execute(
                """SELECT p.id, p.title, p.abstract, p.doi, p.publication_year, p.authors,
                          p.venue, p.landing_page_url, p.open_access_url, p.source_name,
                          p.created_at,
                          (SELECT COUNT(*) FROM document_chunks dc WHERE dc.paper_id = p.id) AS chunk_count
                   FROM papers p
                   WHERE p.title LIKE ? OR COALESCE(p.doi, '') LIKE ? OR COALESCE(p.authors, '') LIKE ?
                      OR COALESCE(p.venue, '') LIKE ? OR COALESCE(p.source_name, '') LIKE ?
                   ORDER BY p.created_at DESC, p.id DESC
                   LIMIT ?""",
                (search_term, search_term, search_term, search_term, search_term, bounded_limit),
            ).fetchall()
        else:
            rows = db.execute(
                """SELECT p.id, p.title, p.abstract, p.doi, p.publication_year, p.authors,
                          p.venue, p.landing_page_url, p.open_access_url, p.source_name,
                          p.created_at,
                          (SELECT COUNT(*) FROM document_chunks dc WHERE dc.paper_id = p.id) AS chunk_count
                   FROM papers p
                   ORDER BY p.created_at DESC, p.id DESC
                   LIMIT ?""",
                (bounded_limit,),
            ).fetchall()
    papers = []
    for row in rows:
        item = dict(row)
        url = (item.get("landing_page_url") or "").strip()
        doi = (item.get("doi") or "").replace("https://doi.org/", "").strip()
        if url.startswith("https://api.elsevier.com/") or url.startswith("http://api.elsevier.com/"):
            url = ""
        elif url.startswith("https://api.openalex.org/"):
            url = f"https://doi.org/{doi}" if doi else url.replace("https://api.openalex.org/", "https://openalex.org/")
        item["landing_page_url"] = url or item.get("open_access_url") or (f"https://doi.org/{doi}" if doi else None)
        papers.append(item)
    return {"papers": papers}
