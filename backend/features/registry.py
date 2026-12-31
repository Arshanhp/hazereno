"""Extensible registry for per-course feature settings."""
from dataclasses import dataclass
from typing import Any, Callable

@dataclass(frozen=True)
class FeatureDefinition:
    key: str
    defaults: dict[str, Any]
    validator: Callable[[dict[str, Any]], dict[str, Any]]
    title: str

_REGISTRY: dict[str, FeatureDefinition] = {}

def register_feature(key: str, title: str, defaults: dict[str, Any], validator: Callable[[dict[str, Any]], dict[str, Any]]) -> None:
    if not key or not key.replace("_", "").isalnum():
        raise ValueError("feature key must be alphanumeric/underscore")
    if key in _REGISTRY:
        raise ValueError(f"feature already registered: {key}")
    _REGISTRY[key] = FeatureDefinition(key, dict(defaults), validator, title)

def get_feature(key: str) -> FeatureDefinition | None:
    return _REGISTRY.get(key)

def list_features() -> list[FeatureDefinition]:
    return list(_REGISTRY.values())
