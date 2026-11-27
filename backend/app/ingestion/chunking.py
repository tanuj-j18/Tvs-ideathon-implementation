import re
from app.core.config import settings


def split_text(text: str, size: int | None = None, overlap: int | None = None) -> list[str]:
    size = max(size or settings.chunk_size, 200)
    overlap = min(max(overlap if overlap is not None else settings.chunk_overlap, 0), size // 2)
    normalized = re.sub(r"\s+", " ", text).strip()
    if not normalized:
        return []
    chunks = []
    start = 0
    while start < len(normalized):
        end = min(start + size, len(normalized))
        if end < len(normalized):
            boundary = normalized.rfind(" ", start + size // 2, end)
            if boundary > start:
                end = boundary
        piece = normalized[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(normalized):
            break
        start = max(end - overlap, start + 1)
    return chunks
