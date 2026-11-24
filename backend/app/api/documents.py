import uuid
from pathlib import Path
from fastapi import APIRouter, BackgroundTasks, File, HTTPException, UploadFile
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
