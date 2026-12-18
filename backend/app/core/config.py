import os
import sys
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


def _default_data_root() -> Path:
    override = os.environ.get("RIDE_DATA_DIR", "").strip()
    if override:
        return Path(override)
    if getattr(sys, "frozen", False):
        local_app = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(local_app) / "TVS RiDE Research Assistant"
    return BACKEND_ROOT


_DATA_ROOT = _default_data_root()
_DEFAULT_DB = str((_DATA_ROOT / "data" / "ride_research.sqlite3") if _DATA_ROOT != BACKEND_ROOT else (BACKEND_ROOT / "data" / "ride_research.sqlite3"))
_DEFAULT_STORAGE = str(_DATA_ROOT / "storage")


class Settings(BaseSettings):
    app_name: str = "TVS RiDE Research Assistant API"
    api_prefix: str = "/api/v1"
    api_token: str | None = os.environ.get("RIDE_API_TOKEN") or None
    database_path: str = _DEFAULT_DB
    storage_path: str = _DEFAULT_STORAGE
    openalex_api_key: str | None = None
    openalex_mailto: str | None = None
    openalex_per_page: int = 10
    local_embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    enable_local_embeddings: bool = True
    openai_api_key: str | None = None
    openai_base_url: str | None = None
    openai_chat_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"
    enable_cloud_embeddings: bool = True
    max_upload_mb: int = 50
    chunk_size: int = 1200
    chunk_overlap: int = 180
    retrieval_top_k: int = 8
    tesseract_cmd: str | None = None
    zotero_api_key: str | None = None
    zotero_user_id: str | None = None
    scopus_api_key: str | None = None
    semantic_scholar_api_key: str | None = None
    crossref_mailto: str | None = None
    web_search_api_key: str | None = None
    web_search_endpoint: str | None = None

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def storage_dir(self) -> Path:
        return Path(self.storage_path)

    @property
    def upload_dir(self) -> Path:
        return self.storage_dir / "uploads"

    @property
    def faiss_dir(self) -> Path:
        return self.storage_dir / "faiss"


settings = Settings()
