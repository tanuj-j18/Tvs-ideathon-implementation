"""Runtime management of user-supplied API keys stored locally in SQLite."""
from __future__ import annotations
import httpx
from app.core.config import settings
from app.database.connection import get_connection

# Capture initial .env / environment defaults so clearing a UI key restores fallback cleanly.
_ENV_DEFAULTS: dict[str, str | None] = {
    "openai_api_key": settings.openai_api_key,
    "openai_base_url": settings.openai_base_url,
    "openai_chat_model": settings.openai_chat_model,
    "scopus_api_key": settings.scopus_api_key,
    "semantic_scholar_api_key": settings.semantic_scholar_api_key,
    "zotero_user_id": settings.zotero_user_id,
    "zotero_api_key": settings.zotero_api_key,
    "openalex_mailto": settings.openalex_mailto,
    "crossref_mailto": settings.crossref_mailto,
    "tesseract_cmd": settings.tesseract_cmd,
}

CREDENTIAL_SPECS: list[dict] = [
    {
        "key": "openai_api_key",
        "label": "OpenAI API Key (or Local Ollama Key)",
        "description": "Used for AI prose synthesis from retrieved [S1..S8] passages and optional cloud embeddings. Without it, local Extractive Fallback runs free.",
        "is_secret": True,
        "placeholder": "sk-... (or 'ollama' for local Ollama)",
    },
    {
        "key": "openai_base_url",
        "label": "Custom LLM Base URL (Optional)",
        "description": "Leave empty for official OpenAI. Set to http://localhost:11434/v1 to use local Ollama models offline.",
        "is_secret": False,
        "placeholder": "https://api.openai.com/v1 or http://localhost:11434/v1",
    },
    {
        "key": "openai_chat_model",
        "label": "Chat Synthesis Model",
        "description": "Model name used when OpenAI/Ollama key is configured.",
        "is_secret": False,
        "placeholder": "gpt-4o-mini",
    },
    {
        "key": "scopus_api_key",
        "label": "Elsevier Scopus API Key",
        "description": "Required for Scopus institutional engineering literature search (TITLE-ABS-KEY queries).",
        "is_secret": True,
        "placeholder": "Enter Elsevier X-ELS-APIKey",
    },
    {
        "key": "semantic_scholar_api_key",
        "label": "Semantic Scholar API Key (Optional)",
        "description": "Optional key to increase Semantic Scholar rate limits. Works free without a key for normal searches.",
        "is_secret": True,
        "placeholder": "Optional Semantic Scholar x-api-key",
    },
    {
        "key": "zotero_user_id",
        "label": "Zotero Web User ID (Optional)",
        "description": "Numeric user ID from zotero.org/settings/keys for cloud sync. Not needed for Zotero Desktop Local API.",
        "is_secret": False,
        "placeholder": "e.g. 12345678",
    },
    {
        "key": "zotero_api_key",
        "label": "Zotero Web API Key (Optional)",
        "description": "Private key from zotero.org/settings/keys for cloud library & PDF attachment sync.",
        "is_secret": True,
        "placeholder": "Enter Zotero Web API key",
    },
    {
        "key": "openalex_mailto",
        "label": "Polite Pool Email (OpenAlex / Crossref)",
        "description": "Optional email sent in polite API headers to get faster responses from OpenAlex and Crossref.",
        "is_secret": False,
        "placeholder": "researcher@example.com",
    },
    {
        "key": "tesseract_cmd",
        "label": "Tesseract OCR Executable Path (Optional)",
        "description": "Full path to tesseract.exe for OCR fallback on scanned image PDFs.",
        "is_secret": False,
        "placeholder": r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    },
]

ALLOWED_KEYS = {spec["key"] for spec in CREDENTIAL_SPECS}


def _mask_secret(value: str) -> str:
    clean = value.strip()
    if len(clean) <= 8:
        return "••••••••"
    return f"{clean[:4]}••••{clean[-4:]}"


def apply_runtime_credentials() -> None:
    """Sync SQLite app_credentials over initial .env defaults on the live settings singleton."""
    with get_connection() as db:
        rows = db.execute("SELECT key, value FROM app_credentials").fetchall()
    stored = {row["key"]: row["value"] for row in rows if row["key"] in ALLOWED_KEYS}
    for key in ALLOWED_KEYS:
        val = stored.get(key)
        if val is not None and val.strip() != "":
            setattr(settings, key, val.strip())
            if key == "openalex_mailto":
                settings.crossref_mailto = val.strip()
        else:
            setattr(settings, key, _ENV_DEFAULTS.get(key))
            if key == "openalex_mailto":
                settings.crossref_mailto = _ENV_DEFAULTS.get("crossref_mailto") or val


def get_credentials_summary() -> list[dict]:
    """Return masked status of all configurable credentials without exposing plaintext secrets."""
    with get_connection() as db:
        rows = db.execute("SELECT key, value, updated_at FROM app_credentials").fetchall()
    ui_stored = {row["key"]: row for row in rows}
    items: list[dict] = []
    for spec in CREDENTIAL_SPECS:
        key = spec["key"]
        effective = getattr(settings, key, None)
        ui_row = ui_stored.get(key)
        configured = bool(effective and str(effective).strip())
        source = "ui" if (ui_row and ui_row["value"].strip()) else ("env" if configured else "none")
        preview = ""
        if configured:
            val_str = str(effective).strip()
            preview = _mask_secret(val_str) if spec["is_secret"] else val_str
        items.append({
            **spec,
            "configured": configured,
            "source": source,
            "preview": preview,
            "updated_at": ui_row["updated_at"] if ui_row else None,
        })
    return items


def save_credentials(payload: dict[str, str]) -> list[str]:
    unknown = set(payload) - ALLOWED_KEYS
    if unknown:
        raise ValueError(f"Unsupported credential keys: {', '.join(sorted(unknown))}")
    updated: list[str] = []
    with get_connection() as db:
        for key, raw_val in payload.items():
            if raw_val is None:
                continue
            cleaned = str(raw_val).strip()
            if not cleaned:
                continue
            db.execute(
                """INSERT INTO app_credentials(key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
                   ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP""",
                (key, cleaned),
            )
            updated.append(key)
    apply_runtime_credentials()
    return updated


def delete_credential(key: str) -> None:
    if key not in ALLOWED_KEYS:
        raise ValueError(f"Unsupported credential key: {key}")
    with get_connection() as db:
        db.execute("DELETE FROM app_credentials WHERE key=?", (key,))
    apply_runtime_credentials()


def verify_provider_key(provider: str) -> dict:
    """Safely test live connectivity using currently configured credentials."""
    if provider == "openai":
        if not settings.openai_api_key:
            return {"ok": False, "provider": "openai", "message": "OpenAI API key is not configured yet."}
        try:
            from openai import OpenAI
            client = OpenAI(
                api_key=settings.openai_api_key,
                base_url=settings.openai_base_url or None,
                timeout=12.0,
            )
            client.models.list()
            return {"ok": True, "provider": "openai", "message": f"Connected successfully ({settings.openai_chat_model})."}
        except Exception as exc:
            return {"ok": False, "provider": "openai", "message": f"Verification failed: {type(exc).__name__}"}

    if provider == "scopus":
        if not settings.scopus_api_key:
            return {"ok": False, "provider": "scopus", "message": "Scopus API key is not configured yet."}
        try:
            with httpx.Client(timeout=12.0) as client:
                res = client.get(
                    "https://api.elsevier.com/content/search/scopus",
                    params={"query": 'TITLE-ABS-KEY("battery")', "count": 1},
                    headers={"X-ELS-APIKey": settings.scopus_api_key, "Accept": "application/json"},
                )
            if res.status_code == 200:
                return {"ok": True, "provider": "scopus", "message": "Scopus API key verified and entitled."}
            return {"ok": False, "provider": "scopus", "message": f"Scopus returned HTTP {res.status_code} (check entitlement/key)."}
        except Exception as exc:
            return {"ok": False, "provider": "scopus", "message": f"Scopus check failed: {type(exc).__name__}"}

    if provider == "zotero_web":
        if not (settings.zotero_api_key and settings.zotero_user_id):
            return {"ok": False, "provider": "zotero_web", "message": "Both Zotero User ID and Web API Key are required."}
        try:
            with httpx.Client(timeout=12.0) as client:
                res = client.get(
                    f"https://api.zotero.org/users/{settings.zotero_user_id}/items",
                    params={"format": "json", "limit": 1},
                    headers={"Zotero-API-Key": settings.zotero_api_key, "Zotero-API-Version": "3"},
                )
            if res.status_code == 200:
                return {"ok": True, "provider": "zotero_web", "message": "Zotero Web API credentials verified."}
            return {"ok": False, "provider": "zotero_web", "message": f"Zotero Web returned HTTP {res.status_code}."}
        except Exception as exc:
            return {"ok": False, "provider": "zotero_web", "message": f"Zotero Web check failed: {type(exc).__name__}"}

    raise ValueError(f"Unsupported provider check: {provider}")
