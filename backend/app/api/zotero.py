from fastapi import APIRouter, HTTPException, Query
from fastapi import BackgroundTasks
from app.integrations.zotero import connection_status, list_zotero_papers, sync_library, sync_pdf_attachments
from app.services.documents import process_document
from app.database.connection import get_connection

router = APIRouter(prefix="/integrations/zotero", tags=["zotero"])

@router.get("/status")
def get_status():
    return connection_status()

@router.post("/sync")
def sync(library: str = Query(default="local", pattern="^(local|web)$"), limit: int = Query(default=1000, ge=1, le=5000)):
    try:
        return sync_library(library=library, limit=limit)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        # Avoid returning API keys, request headers, or raw upstream response bodies.
        raise HTTPException(status_code=502, detail=f"Zotero {library} sync failed ({type(exc).__name__}). Check Zotero/API access and backend logs.") from exc

@router.get("/papers")
def papers(limit: int = Query(default=100, ge=1, le=500)):
    return {"papers": list_zotero_papers(limit)}

@router.post("/sync-attachments")
def sync_attachments(background_tasks: BackgroundTasks, library: str = Query(default="local", pattern="^(local|web)$"), limit: int = Query(default=1000, ge=1, le=5000)):
    try:
        result = sync_pdf_attachments(library=library, limit=limit)
        with get_connection() as db:
            rows = db.execute("SELECT id FROM documents WHERE status='queued' ORDER BY created_at DESC LIMIT ?", (result["pdfs_queued"],)).fetchall()
        for row in rows:
            background_tasks.add_task(process_document, row["id"])
        return result
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Zotero attachment sync failed ({type(exc).__name__}). Check Zotero/API access.") from exc
