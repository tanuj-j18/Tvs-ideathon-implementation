from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.health import router as health_router
from app.api.research import router as research_router
from app.api.documents import router as documents_router
from app.api.zotero import router as zotero_router
from app.api.sources import router as sources_router
from app.api.intelligence import router as intelligence_router
from app.api.workspace import router as workspace_router
from app.core.config import settings
from app.core.credentials import apply_runtime_credentials
from app.database.connection import initialize_database

@asynccontextmanager
async def lifespan(_: FastAPI):
    initialize_database()
    apply_runtime_credentials()
    yield

app = FastAPI(title=settings.app_name, version="0.6.0", lifespan=lifespan)
# Development origins only. Production Tauri packaging should replace this with
# the exact Tauri origin and the per-launch backend token handshake.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(health_router, prefix=settings.api_prefix)
app.include_router(research_router, prefix=settings.api_prefix)
app.include_router(documents_router, prefix=settings.api_prefix)
app.include_router(zotero_router, prefix=settings.api_prefix)
app.include_router(sources_router, prefix=settings.api_prefix)
app.include_router(intelligence_router, prefix=settings.api_prefix)
app.include_router(workspace_router, prefix=settings.api_prefix)
