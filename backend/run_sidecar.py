"""Standalone sidecar entrypoint for PyInstaller-bundled desktop distribution."""
import multiprocessing
import os
import sys


def _ensure_stdio() -> None:
    # PyInstaller --noconsole binaries on Windows have None stdout/stderr; Uvicorn logging needs valid streams.
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")


if __name__ == "__main__":
    multiprocessing.freeze_support()
    _ensure_stdio()

    import uvicorn
    from app.main import app

    host = os.environ.get("RIDE_HOST", "127.0.0.1")
    port = int(os.environ.get("RIDE_PORT", "8765"))
    uvicorn.run(app, host=host, port=port, log_level="warning")
