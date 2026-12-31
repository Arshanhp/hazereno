"""Model-aware face embedding validation and comparison (no HTTP dependencies)."""
from __future__ import annotations
import math
from typing import Iterable, Sequence
import config

ARCFACE_MODEL_ID = "arcface-mobilefacenet-w600k-v1"
def supported_models() -> set[str]:
    """Configured model allow-list; a new model can be enabled without editing HTTP routers."""
    import os
    configured={item.strip() for item in os.getenv("FACE_SUPPORTED_MODELS", "").split(",") if item.strip()}
    configured.add(ARCFACE_MODEL_ID)
    configured.add(config.FACE_MODEL_ID)
    return configured

def dimensions_for(model_name: str) -> int:
    import os
    key="FACE_DIMENSIONS_"+"".join(ch if ch.isalnum() else "_" for ch in model_name).upper()
    raw=os.getenv(key, os.getenv("FACE_EMBEDDING_DIMENSIONS", "512"))
    try: value=int(raw)
    except (ValueError,TypeError): value=512
    if not 64 <= value <= 2048: raise ValueError("ابعاد مدل چهره نامعتبر است.")
    return value

class FaceModelMismatch(ValueError):
    """Raised when embeddings from different models/dimensions are compared."""

class InvalidEmbedding(ValueError):
    """Raised when an embedding is malformed or non-finite."""

def threshold_for(model_name: str) -> float:
    """Return the model-specific cosine threshold, defaulting conservatively."""
    env_key = "FACE_THRESHOLD_" + "".join(ch if ch.isalnum() else "_" for ch in model_name).upper()
    import os
    raw = os.getenv(env_key)
    try:
        threshold = float(raw) if raw is not None else (
            config.FACE_THRESHOLD if model_name == ARCFACE_MODEL_ID else 0.40
        )
    except (TypeError, ValueError):
        threshold = 0.40
    if not -1.0 <= threshold <= 1.0:
        raise ValueError(f"Invalid cosine threshold for {model_name}")
    return threshold

def validate_embedding(vector: Sequence[float], expected_dimensions: int | None = None) -> list[float]:
    if not isinstance(vector, (list, tuple)) or not 64 <= len(vector) <= 2048:
        raise InvalidEmbedding("طول بردار چهره معتبر نیست.")
    if expected_dimensions is not None and len(vector) != expected_dimensions:
        raise InvalidEmbedding("ابعاد بردار چهره با مدل ثبت‌شده مطابقت ندارد.")
    vals=[]
    for value in vector:
        try: x=float(value)
        except (TypeError, ValueError): raise InvalidEmbedding("بردار چهره معتبر نیست.")
        if not math.isfinite(x) or abs(x)>1e6: raise InvalidEmbedding("بردار چهره معتبر نیست.")
        vals.append(x)
    norm=math.sqrt(sum(x*x for x in vals))
    if norm <= 1e-12: raise InvalidEmbedding("بردار چهره تهی است.")
    return [x/norm for x in vals]

def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    if len(a) != len(b) or not a:
        raise FaceModelMismatch("ابعاد بردارهای چهره یکسان نیست.")
    na=math.sqrt(sum(float(x)*float(x) for x in a)); nb=math.sqrt(sum(float(y)*float(y) for y in b))
    if na <= 1e-12 or nb <= 1e-12: raise InvalidEmbedding("بردار چهره تهی است.")
    return max(-1.0, min(1.0, sum(float(x)*float(y) for x,y in zip(a,b))/(na*nb)))

def compare_samples(reference_model: str, reference_dimensions: int,
                    references: Iterable[Sequence[float]], query_model: str,
                    query: Sequence[float]) -> tuple[float, float]:
    """Return (best cosine, configured threshold), rejecting model/dimension mismatch."""
    if reference_model != query_model:
        raise FaceModelMismatch("نسخهٔ مدل چهره عوض شده است؛ لطفاً عکس مرجع را دوباره ثبت کن.")
    if query_model not in supported_models():
        raise FaceModelMismatch("مدل چهره پشتیبانی نمی‌شود؛ ثبت مجدد چهره لازم است.")
    q=validate_embedding(query, reference_dimensions)
    refs=[validate_embedding(v, reference_dimensions) for v in references]
    if not refs: raise InvalidEmbedding("نمونهٔ مرجع چهره پیدا نشد؛ چهره را دوباره ثبت کن.")
    return max(cosine_similarity(r,q) for r in refs), threshold_for(query_model)
