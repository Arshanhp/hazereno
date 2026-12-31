"""In-app and Telegram notifications; persistence is authoritative if Telegram is unavailable."""
from __future__ import annotations
import sqlite3
from typing import Callable

def notify_student(conn: sqlite3.Connection, *, student_id: int, telegram_id: int | None,
                   session_id: int | None, kind: str, body: str, created_at: int,
                   telegram_send: Callable[..., object] | None = None) -> int:
    cur=conn.execute(
        "INSERT INTO student_notifications(student_id,session_id,kind,body,created_at) VALUES(?,?,?,?,?)",
        (student_id, session_id, kind, body, created_at),
    )
    notification_id=int(cur.lastrowid)
    if telegram_id and telegram_send:
        try: telegram_send("sendMessage", chat_id=telegram_id, text=body)
        except Exception: pass
    return notification_id
