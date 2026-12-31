"""Domain service for absence-excuse requests; independent from FastAPI routes."""
from __future__ import annotations
import sqlite3
from typing import Callable

from services.notifications import notify_student


class AbsenceExcuseError(Exception):
    def __init__(self, status_code: int, code: str, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def create_excuse(conn: sqlite3.Connection, *, student_id: int, telegram_id: int,
                  session_id: int, reason: str, timestamp: int,
                  telegram_send: Callable[..., object] | None = None) -> dict:
    row = conn.execute(
        """SELECT a.status,s.course_id,c.name course_name
           FROM attendance a JOIN sessions s ON s.id=a.session_id
           JOIN courses c ON c.id=s.course_id
           WHERE a.session_id=? AND a.student_id=?""",
        (session_id, student_id),
    ).fetchone()
    if not row or row["status"] not in ("absent", "excused_absence"):
        raise AbsenceExcuseError(409, "not_absent", "برای این جلسه غیبت قابل درخواست پیدا نشد.")
    existing = conn.execute(
        "SELECT id FROM absence_excuses WHERE session_id=? AND student_id=?",
        (session_id, student_id),
    ).fetchone()
    if existing:
        raise AbsenceExcuseError(409, "excuse_exists", "برای این جلسه قبلاً درخواست غیبت موجه فرستاده‌ای.")
    cur = conn.execute(
        "INSERT INTO absence_excuses(session_id,student_id,reason,status,created_at) VALUES(?,?,?,'pending',?)",
        (session_id, student_id, reason.strip(), timestamp),
    )
    message = f"درخواست غیبت موجه برای درس «{row['course_name']}» ارسال شد و در انتظار بررسی استاد است."
    notify_student(conn, student_id=student_id, telegram_id=telegram_id, session_id=session_id,
                   kind="excuse_submitted", body=message, created_at=timestamp, telegram_send=telegram_send)
    conn.commit()
    return {"ok": True, "id": int(cur.lastrowid), "status": "pending"}


def review_excuse(conn: sqlite3.Connection, *, teacher_id: int, excuse_id: int,
                  decision: str, review_note: str, timestamp: int,
                  telegram_send: Callable[..., object] | None = None) -> dict:
    row = conn.execute(
        """SELECT e.*,s.course_id,c.name course_name,st.telegram_id
           FROM absence_excuses e JOIN sessions s ON s.id=e.session_id
           JOIN courses c ON c.id=s.course_id JOIN students st ON st.id=e.student_id
           WHERE e.id=? AND c.teacher_id=?""",
        (excuse_id, teacher_id),
    ).fetchone()
    if not row:
        raise AbsenceExcuseError(404, "not_found", "درخواست غیبت موجه پیدا نشد.")
    if row["status"] != "pending":
        raise AbsenceExcuseError(409, "already_reviewed", "این درخواست قبلاً بررسی شده است.")
    note = review_note.strip() or None
    conn.execute(
        "UPDATE absence_excuses SET status=?,reviewed_at=?,reviewed_by=?,review_note=? WHERE id=?",
        (decision, timestamp, teacher_id, note, excuse_id),
    )
    if decision == "approved":
        conn.execute(
            """UPDATE attendance SET status='excused_absence',
               method=CASE WHEN method='manual' THEN method ELSE 'excuse' END,
               manual_reason=COALESCE(manual_reason,?) WHERE session_id=? AND student_id=?""",
            (row["reason"], row["session_id"], row["student_id"]),
        )
    label = "تأیید شد؛ وضعیت جلسه به غیبت موجه تغییر کرد" if decision == "approved" else "رد شد"
    message = f"درخواست غیبت موجه درس «{row['course_name']}» {label}."
    if note:
        message += f" توضیح استاد: {note}"
    notify_student(conn, student_id=row["student_id"], telegram_id=row["telegram_id"],
                   session_id=row["session_id"], kind="excuse_result", body=message,
                   created_at=timestamp, telegram_send=telegram_send)
    conn.commit()
    return {"ok": True, "status": decision,
            "attendance_status": "excused_absence" if decision == "approved" else "absent"}
