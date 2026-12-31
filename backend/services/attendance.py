"""Reusable attendance-domain rules and persistence, separate from FastAPI handlers."""
from __future__ import annotations
import sqlite3


class DuplicateAttendance(Exception):
    """A student already has an attendance record for this session."""


def challenge_result_matches(*, expected_fingers: int, expected_direction: str,
                             observed_fingers: int, observed_direction: str) -> bool:
    """Check client-observed results against the random challenge kept by the server."""
    return int(observed_fingers) == int(expected_fingers) and observed_direction == expected_direction


def record_attendance(conn: sqlite3.Connection, *, session_id: int, student_id: int,
                      timestamp: int, distance: float | None, gps_accuracy: float | None,
                      similarity: float, photo_path: str | None, method: str,
                      manual_reason: str | None) -> None:
    """Insert a single auditable attendance record. The caller owns the transaction."""
    try:
        conn.execute(
            """INSERT INTO attendance (session_id, student_id, timestamp, distance, gps_accuracy,
                                       face_similarity, status, photo_path, method, manual_reason)
               VALUES (?, ?, ?, ?, ?, ?, 'present', ?, ?, ?)""",
            (session_id, student_id, timestamp, distance, gps_accuracy, similarity, photo_path, method, manual_reason),
        )
    except sqlite3.IntegrityError as exc:
        raise DuplicateAttendance() from exc
