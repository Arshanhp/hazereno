"""Persistence and validation for pluggable, per-course feature settings (no HTTP imports)."""
from __future__ import annotations
import json
import sqlite3
from typing import Any

from features import registry


class FeatureSettingsError(ValueError):
    def __init__(self, code: str, message: str, status_code: int = 422):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def get_course_feature_settings(conn: sqlite3.Connection, course_id: int, feature_key: str) -> dict[str, Any]:
    definition = registry.get_feature(feature_key)
    if definition is None:
        raise FeatureSettingsError("feature_not_found", "قابلیت تنظیم‌شده پیدا نشد.", 404)
    row = conn.execute(
        "SELECT settings_json FROM course_feature_settings WHERE course_id=? AND feature_key=?",
        (course_id, feature_key),
    ).fetchone()
    values = dict(definition.defaults)
    if row:
        try:
            saved = json.loads(row["settings_json"])
            if isinstance(saved, dict):
                values.update(saved)
        except (json.JSONDecodeError, TypeError):
            pass
    try:
        return definition.validator(values)
    except (ValueError, TypeError):
        # Recover safely to validated defaults if a manually edited/old value is malformed.
        return dict(definition.defaults)


def update_course_feature_settings(
    conn: sqlite3.Connection, *, course_id: int, feature_key: str,
    patch: dict[str, Any], timestamp: int, updated_by: int,
) -> dict[str, Any]:
    definition = registry.get_feature(feature_key)
    if definition is None:
        raise FeatureSettingsError("feature_not_found", "قابلیت تنظیم‌شده پیدا نشد.", 404)
    values = get_course_feature_settings(conn, course_id, feature_key)
    values.update(patch)
    try:
        normalized = definition.validator(values)
    except (ValueError, TypeError) as exc:
        raise FeatureSettingsError("invalid_feature_settings", str(exc), 422) from exc
    conn.execute(
        """INSERT INTO course_feature_settings(course_id,feature_key,settings_json,updated_at,updated_by)
           VALUES(?,?,?,?,?) ON CONFLICT(course_id,feature_key) DO UPDATE SET
           settings_json=excluded.settings_json,updated_at=excluded.updated_at,updated_by=excluded.updated_by""",
        (course_id, feature_key, json.dumps(normalized, separators=(",", ":")), timestamp, updated_by),
    )
    conn.commit()
    return normalized
