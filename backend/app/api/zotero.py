from fastapi import APIRouter, BackgroundTasks, HTTPException, Query
from pydantic import BaseModel, Field
from app.core.credentials import delete_credential, save_credentials
from app.integrations.zotero import WEB_BASE, connection_status, list_zotero_papers, sync_library, sync_pdf_attachments
from app.services.documents import process_document
from app.database.connection import get_connection
import httpx

router = APIRouter(prefix="/integrations/zotero", tags=["zotero"])


class ZoteroConnectRequest(BaseModel):
    api_key: str = Field(min_length=6, max_length=200)
    user_id: str | None = None


@router.get("/status")
def get_status():
    return connection_status()


@router.post("/connect")
def connect_web_account(payload: ZoteroConnectRequest):
    """Connect Zotero Cloud using an API key and auto-resolve numeric userID via Zotero /keys/current."""
    key = payload.api_key.strip()
    user_id = (payload.user_id or "").strip() or None
    username = None
    try:
        with httpx.Client(timeout=12.0, headers={"Zotero-API-Key": key, "Zotero-API-Version": "3"}) as client:
            key_res = client.get(f"{WEB_BASE}/keys/current")
            if key_res.status_code in (401, 403):
                raise HTTPException(status_code=400, detail="Invalid Zotero API key. Please check the key from zotero.org/settings/keys.")
            key_res.raise_for_status()
            info = key_res.json()
            resolved_id = str(info.get("userID") or "").strip()
            username = info.get("username")
            if not user_id:
                user_id = resolved_id
            if not user_id:
                raise HTTPException(status_code=400, detail="Could not resolve Zotero User ID from this key; please enter your numeric User ID.")
            # Verify library read access works cleanly
            lib_res = client.get(f"{WEB_BASE}/users/{user_id}/items", params={"format": "json", "limit": 1})
            if lib_res.status_code == 403:
                raise HTTPException(status_code=400, detail="This Zotero API key does not have library read permission enabled.")
            lib_res.raise_for_status()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Could not reach Zotero Cloud ({type(exc).__name__}).") from exc

    save_credentials({"zotero_api_key": key, "zotero_user_id": user_id})
    return {
        "ok": True,
        "user_id": user_id,
        "username": username,
        "message": f"Connected Zotero Web account{f' ({username})' if username else ''} · User ID {user_id}",
    }


@router.post("/disconnect")
def disconnect_web_account():
    delete_credential("zotero_api_key")
    delete_credential("zotero_user_id")
    return {"ok": True, "message": "Zotero Web credentials cleared."}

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
        doc_ids = result.get("document_ids") or []
        if not doc_ids and result.get("pdfs_queued", 0) > 0:
            with get_connection() as db:
                rows = db.execute("SELECT id FROM documents WHERE status='queued' ORDER BY created_at DESC LIMIT ?", (result["pdfs_queued"],)).fetchall()
            doc_ids = [row["id"] for row in rows]
        for doc_id in doc_ids:
            background_tasks.add_task(process_document, doc_id)
        return result
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Zotero attachment sync failed ({type(exc).__name__}). Check Zotero/API access.") from exc
