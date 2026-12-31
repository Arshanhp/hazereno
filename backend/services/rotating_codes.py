"""Secure per-session rotating attendance code; independent of the HTTP layer."""
from __future__ import annotations
import hashlib, hmac

def code_for(secret: str, unix_time: int, interval_seconds: int) -> str:
    if not secret: raise ValueError("جلسه راز کد چرخشی ندارد.")
    step=max(30,min(60,int(interval_seconds)))
    counter=int(unix_time)//step
    digest=hmac.new(secret.encode("utf-8"), str(counter).encode("ascii"), hashlib.sha256).digest()
    value=int.from_bytes(digest[:8], "big") % 1_000_000
    return f"{value:06d}"

def accepted_codes(secret: str, unix_time: int, interval_seconds: int) -> set[str]:
    step=max(30,min(60,int(interval_seconds)))
    return {code_for(secret, unix_time, step), code_for(secret, unix_time-step, step)}


def resolve_active_session(conn, code: str, *, timestamp: int, get_settings, normalize_code):
    """Resolve static or rotating course codes; callable dependencies keep this layer HTTP-free."""
    wanted = normalize_code(code)
    rows = conn.execute(
        """SELECT s.*, c.name AS course_name, c.course_code AS course_code
           FROM sessions s JOIN courses c ON c.id=s.course_id
           WHERE s.is_active=1 AND s.end_time>? ORDER BY s.id DESC""",
        (timestamp,),
    ).fetchall()
    for session in rows:
        settings = get_settings(conn, session["course_id"], "rotating_code")
        if not settings["enabled"]:
            if normalize_code(session["session_code"]) == wanted:
                return session
            continue
        secret = session["rotating_secret"] if "rotating_secret" in session.keys() else ""
        if secret and wanted in accepted_codes(secret, timestamp, settings["interval_seconds"]):
            return session
    return None
