"""Session lifecycle business rules independent from HTTP routing."""
from __future__ import annotations
import sqlite3
from typing import Callable

from services.notifications import notify_student


def close_session_and_record_absences(
    conn: sqlite3.Connection,
    *,
    session_id: int,
    course_id: int,
    timestamp: int,
    telegram_send: Callable[..., object] | None = None,
) -> dict[str, int]:
    """Close a session and materialize absences for every roster entry without a record.

    Registered students get an `attendance` row and an in-app/TG excuse prompt. Roster-only
    students get a `roster_attendance` row so that the report is durable even before they register.
    Existing manual or automatic attendance records are never overwritten.
    """
    course = conn.execute("SELECT name FROM courses WHERE id=?", (course_id,)).fetchone()
    if not course:
        raise ValueError("درس جلسه پیدا نشد.")
    conn.execute("UPDATE sessions SET is_active=0,end_time=? WHERE id=?", (timestamp, session_id))
    missing = conn.execute(
        """SELECT r.student_number,r.first_name,r.last_name,r.telegram_id,
                  st.id student_id,st.telegram_id registered_telegram_id
           FROM course_roster r
           LEFT JOIN students st ON st.student_number=r.student_number
           LEFT JOIN attendance a ON a.session_id=? AND a.student_id=st.id
           LEFT JOIN roster_attendance ra ON ra.session_id=? AND ra.student_number=r.student_number
           WHERE r.course_id=? AND a.id IS NULL AND ra.id IS NULL
           ORDER BY r.student_number""",
        (session_id, session_id, course_id),
    ).fetchall()
    registered_absences = 0
    roster_absences = 0
    for item in missing:
        reason = "غیبت ثبت‌شده هنگام پایان جلسه"
        if item["student_id"] is not None:
            conn.execute(
                """INSERT OR IGNORE INTO attendance
                   (session_id,student_id,timestamp,status,method,manual_reason)
                   VALUES(?,?,?,'absent','roster',?)""",
                (session_id, item["student_id"], timestamp, reason),
            )
            if conn.execute("SELECT changes()").fetchone()[0]:
                registered_absences += 1
                already_notified = conn.execute(
                    """SELECT 1 FROM student_notifications
                       WHERE student_id=? AND session_id=? AND kind='absence_excuse_prompt' LIMIT 1""",
                    (item["student_id"], session_id),
                ).fetchone()
                if not already_notified:
                    notice = (
                        f"برای جلسهٔ درس «{course['name']}» غایب ثبت شدی. "
                        "اگر دلیل موجه داری، از بخش پیام‌های برنامه برای همین جلسه دلیل بنویس. "
                        f"شناسه جلسه: {session_id}"
                    )
                    notify_student(
                        conn,
                        student_id=item["student_id"],
                        telegram_id=item["registered_telegram_id"],
                        session_id=session_id,
                        kind="absence_excuse_prompt",
                        body=notice,
                        created_at=timestamp,
                        telegram_send=telegram_send,
                    )
        else:
            conn.execute(
                """INSERT OR IGNORE INTO roster_attendance
                   (session_id,student_number,first_name,last_name,status,timestamp,method,manual_reason)
                   VALUES(?,?,?,?, 'absent',?,'roster',?)""",
                (session_id, item["student_number"], item["first_name"], item["last_name"], timestamp, reason),
            )
            roster_absences += max(0, conn.execute("SELECT changes()").fetchone()[0])
    conn.commit()
    return {"registered_absences": registered_absences, "roster_absences": roster_absences}
