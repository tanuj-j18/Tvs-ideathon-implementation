from fastapi import APIRouter
import shutil
import importlib.util
from app.core.config import settings
from app.database.connection import get_connection

router = APIRouter(tags=["system"])

@router.get("/health")
def health_check() -> dict:
    with get_connection() as db:
        paper_count = db.execute("SELECT COUNT(*) FROM papers").fetchone()[0]
        document_count = db.execute("SELECT COUNT(*) FROM documents").fetchone()[0]
        chunk_count = db.execute("SELECT COUNT(*) FROM document_chunks").fetchone()[0]
        vector_count = db.execute("SELECT COUNT(*) FROM chunk_embeddings").fetchone()[0]
    try:
        import faiss  # noqa: F401
        faiss_available = True
    except ImportError:
        faiss_available = False
    return {
        "status": "ok", "service": "ride-research-assistant",
        "capabilities": {
            "openalex": True,
            "local_embeddings_configured": bool(settings.enable_local_embeddings and importlib.util.find_spec("fastembed")),
            "cloud_embeddings_configured": bool(settings.enable_cloud_embeddings and settings.openai_api_key),
            "cloud_llm_configured": bool(settings.openai_api_key),
            "faiss_available": faiss_available,
            "ocr_configured": bool(settings.tesseract_cmd or shutil.which("tesseract")),
            "zotero_web_configured": bool(settings.zotero_api_key and settings.zotero_user_id),
            "scopus_configured": bool(settings.scopus_api_key),
            "semantic_scholar_key_configured": bool(settings.semantic_scholar_api_key),
            "web_search_configured": bool(settings.web_search_api_key and settings.web_search_endpoint),
            "fts5_available": True,
        },
        "library": {"papers": paper_count, "documents": document_count,
                    "chunks": chunk_count, "vectors": vector_count},
    }
