import hashlib
from functools import lru_cache
import numpy as np
from app.core.config import settings


@lru_cache(maxsize=1)
def _local_model():
    from fastembed import TextEmbedding
    return TextEmbedding(model_name=settings.local_embedding_model)


def _profile_id(provider: str, model: str) -> str:
    return hashlib.sha1(f"{provider}:{model}".encode()).hexdigest()[:16]


def _save_profile(provider: str, model: str, dimensions: int) -> str:
    from app.database.connection import get_connection
    profile_id = _profile_id(provider, model)
    with get_connection() as db:
        db.execute("""INSERT INTO embedding_profiles(id, provider, model, dimensions)
                     VALUES (?, ?, ?, ?) ON CONFLICT(provider, model)
                     DO UPDATE SET dimensions=excluded.dimensions""",
                   (profile_id, provider, model, dimensions))
    return profile_id


def embed_local(texts: list[str]) -> tuple[str, np.ndarray]:
    if not settings.enable_local_embeddings:
        raise RuntimeError("Local embeddings are disabled in configuration")
    vectors = np.asarray(list(_local_model().embed(texts)), dtype=np.float32)
    if vectors.ndim != 2 or len(vectors) != len(texts):
        raise RuntimeError("Local embedding model returned an invalid vector batch")
    _normalize(vectors)
    profile_id = _save_profile("local", settings.local_embedding_model, int(vectors.shape[1]))
    return profile_id, vectors


def embed_cloud(texts: list[str]) -> tuple[str, np.ndarray]:
    if not settings.enable_cloud_embeddings or not settings.openai_api_key:
        raise RuntimeError("Cloud embeddings are not configured; set OPENAI_API_KEY")
    from openai import OpenAI
    client = OpenAI(api_key=settings.openai_api_key, base_url=settings.openai_base_url or None, timeout=60.0)
    response = client.embeddings.create(model=settings.openai_embedding_model, input=texts)
    vectors = np.asarray([item.embedding for item in sorted(response.data, key=lambda item: item.index)], dtype=np.float32)
    _normalize(vectors)
    profile_id = _save_profile("cloud", settings.openai_embedding_model, int(vectors.shape[1]))
    return profile_id, vectors


def _normalize(vectors: np.ndarray) -> None:
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    np.divide(vectors, np.maximum(norms, 1e-12), out=vectors)


def index_chunks(chunk_ids: list[str], texts: list[str]) -> dict[str, int | str]:
    if not chunk_ids:
        return {"indexed": 0, "local": 0, "cloud": 0}
    from app.database.connection import get_connection
    indexed = {"local": 0, "cloud": 0}
    errors: list[str] = []
    # Keep batches bounded for both local model memory and cloud API token limits.
    for provider, embedder in (("local", embed_local), ("cloud", embed_cloud)):
        try:
            for offset in range(0, len(chunk_ids), 48):
                batch_ids = chunk_ids[offset:offset + 48]
                batch_texts = texts[offset:offset + 48]
                profile_id, vectors = embedder(batch_texts)
                with get_connection() as db:
                    for chunk_id, vector in zip(batch_ids, vectors):
                        db.execute("""INSERT INTO chunk_embeddings(chunk_id, profile_id, vector)
                                      VALUES (?, ?, ?) ON CONFLICT(chunk_id, profile_id)
                                      DO UPDATE SET vector=excluded.vector""",
                                   (chunk_id, profile_id, vector.astype(np.float32).tobytes()))
                indexed[provider] += len(batch_ids)
        except Exception as exc:  # preserve the provider that is still available
            errors.append(f"{provider}: {exc}")
    indexed["indexed"] = max(indexed["local"], indexed["cloud"])
    if errors:
        indexed["warnings"] = " | ".join(errors)
    if not indexed["indexed"]:
        raise RuntimeError("No embedding provider succeeded. " + " | ".join(errors))
    return indexed


def embed_query_for_profile(query: str, provider: str, model: str) -> np.ndarray:
    if provider == "local":
        _, vectors = embed_local([query])
        return vectors[0]
    _, vectors = embed_cloud([query])
    return vectors[0]
