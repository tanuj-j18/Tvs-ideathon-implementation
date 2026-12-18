from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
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

app = FastAPI(title=settings.app_name, version="0.7.0", lifespan=lifespan)

# When launched as a Tauri sidecar with RIDE_API_TOKEN, lock origins & require per-launch Bearer token.
_SIDECAR_ORIGINS = [
    "http://tauri.localhost",
    "https://tauri.localhost",
    "tauri://localhost",
    "http://127.0.0.1:1420",
    "http://localhost:1420",
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_SIDECAR_ORIGINS if settings.api_token else ["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def verify_sidecar_token(request: Request, call_next):
    if settings.api_token and request.method != "OPTIONS" and request.url.path.startswith(settings.api_prefix):
        auth = request.headers.get("Authorization", "")
        if auth != f"Bearer {settings.api_token}":
            return JSONResponse(status_code=401, content={"detail": "Unauthorized local sidecar request"})
    return await call_next(request)


app.include_router(health_router, prefix=settings.api_prefix)
app.include_router(research_router, prefix=settings.api_prefix)
app.include_router(documents_router, prefix=settings.api_prefix)
app.include_router(zotero_router, prefix=settings.api_prefix)
app.include_router(sources_router, prefix=settings.api_prefix)
app.include_router(intelligence_router, prefix=settings.api_prefix)
app.include_router(workspace_router, prefix=settings.api_prefix)
