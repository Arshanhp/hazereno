"""HTTP router for the teacher domain. Business helpers are imported from common/service modules."""
from fastapi import APIRouter
from common import *

router = APIRouter()

@router.post("/api/teacher/login")
def teacher_login(body: LoginIn, request_ip: Optional[str] = Header(None, alias="x-real-ip"),
                  conn=Depends(get_conn)):
    key = (request_ip or "local", body.username.lower())
    if not login_limiter.allow(key):
        raise err(429, "تلاش ورود زیاد بود؛ چند دقیقه بعد دوباره امتحان کن.", "rate")
    row = conn.execute("SELECT * FROM teachers WHERE username = ?", (body.username,)).fetchone()
    ok = security.verify_password(body.password, row["password_hash"] if row else security.DUMMY_HASH)
    if not row or not ok or not row["is_active"]:
        raise err(401, "نام کاربری یا رمز اشتباه است.", "bad_login")
    token = security.new_token()
    conn.execute(
        "INSERT INTO teacher_tokens (token_hash, teacher_id, expires_at) VALUES (?, ?, ?)",
        (security.token_hash(token), row["id"], now() + config.TEACHER_TOKEN_TTL),
    )
    conn.execute("DELETE FROM teacher_tokens WHERE expires_at < ?", (now(),))
    conn.commit()
    return {"token": token, "username": row["username"], "is_admin": bool(row["is_admin"])}

@router.post("/api/teacher/logout")
def teacher_logout(authorization: Optional[str] = Header(None), conn=Depends(get_conn)):
    _, _, value = (authorization or "").partition(" ")
    if value:
        conn.execute("DELETE FROM teacher_tokens WHERE token_hash = ?", (security.token_hash(value),))
        conn.commit()
    return {"ok": True}

@router.get("/api/teacher/courses")
def list_courses(teacher=Depends(current_teacher), conn=Depends(get_conn)):
    rows = conn.execute(
        "SELECT id, course_code, name FROM courses WHERE teacher_id = ? ORDER BY id DESC", (teacher["id"],)
    ).fetchall()
    return [dict(r) for r in rows]

@router.post("/api/teacher/courses")
def create_course(body: CourseIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    cur = conn.execute(
        "INSERT INTO courses (teacher_id, course_code, name, created_at) VALUES (?, ?, ?, ?)",
        (teacher["id"], body.course_code.strip(), body.name.strip(), now()),
    )
    conn.commit()
    return {"id": cur.lastrowid}

@router.post("/api/teacher/sessions")
def create_session(body: SessionIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    course = conn.execute(
        "SELECT id FROM courses WHERE id = ? AND teacher_id = ?", (body.course_id, teacher["id"])
    ).fetchone()
    if not course:
        raise err(404, "درس پیدا نشد.", "not_found")
    t = now()
    for _ in range(30):
        code = f"{secrets.randbelow(900000) + 100000}"
        if not conn.execute(
            "SELECT 1 FROM sessions WHERE session_code = ?", (code,)
        ).fetchone():
            break
    else:
        raise err(500, "ساخت کد جلسه ناموفق بود؛ دوباره امتحان کن.", "code_fail")
    if body.gps_required and (body.latitude is None or body.longitude is None):
        raise err(400, "برای جلسه با GPS اجباری، مختصات کلاس لازم است.", "gps_coordinates_required")
    cur = conn.execute(
        """INSERT INTO sessions (course_id, session_code, latitude, longitude, radius, gps_required, gps_skip_allowed, start_time, end_time, rotating_secret)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (body.course_id, code, body.latitude or 0.0, body.longitude or 0.0, body.radius,
         int(body.gps_required), int(body.gps_skip_allowed), t, t + body.duration_minutes * 60, secrets.token_urlsafe(32)),
    )
    conn.commit()
    return {"id": cur.lastrowid, "session_code": code}

@router.get("/api/teacher/sessions")
def list_sessions(teacher=Depends(current_teacher), conn=Depends(get_conn)):
    rows = conn.execute(
        """SELECT s.id, s.session_code, s.radius, s.start_time, s.end_time, s.is_active,
                  c.name AS course_name,
                  (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id AND a.status IN ('present','late')) + (SELECT COUNT(*) FROM roster_attendance ra WHERE ra.session_id=s.id AND ra.status IN ('present','late')) AS present_count
           FROM sessions s JOIN courses c ON c.id = s.course_id
           WHERE c.teacher_id = ? ORDER BY s.id DESC LIMIT 30""",
        (teacher["id"],),
    ).fetchall()
    t = now()
    return [
        {
            "id": r["id"], "session_code": r["session_code"], "course_name": r["course_name"],
            "radius": r["radius"], "present_count": r["present_count"],
            "active": bool(r["is_active"]) and r["end_time"] > t,
            "start": fmt_jalali(r["start_time"]),
            "remaining_seconds": max(0, r["end_time"] - t) if r["is_active"] else 0,
        }
        for r in rows
    ]

@router.post("/api/teacher/students/{student_id}/ban")
def ban_student(student_id:int, body:BanIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    # Restrict action to students who attended a course owned by this teacher.
    owns=conn.execute("SELECT 1 FROM attendance a JOIN sessions s ON s.id=a.session_id JOIN courses c ON c.id=s.course_id WHERE a.student_id=? AND c.teacher_id=? LIMIT 1",(student_id,teacher["id"])).fetchone()
    if not owns: raise err(404,"دانشجو در کلاس‌های شما یافت نشد.","not_found")
    row=conn.execute("SELECT student_number,is_banned,banned_original_number FROM students WHERE id=?",(student_id,)).fetchone()
    if body.banned:
        if not row["is_banned"]:
            old=row["student_number"]
            conn.execute("UPDATE students SET is_banned=1, ban_reason=?, banned_original_number=?, student_number=? WHERE id=?",(body.reason.strip(),old,f"BANNED-{student_id}-{old}",student_id))
    else:
        original=row["banned_original_number"]
        if original and conn.execute("SELECT 1 FROM students WHERE student_number=? AND id<>?",(original,student_id)).fetchone():
            raise err(409,"شماره اصلی اکنون متعلق به دانشجوی دیگری است؛ شماره را از پنل ادمین تغییر بده و سپس رفع مسدودی کن.","number_taken")
        conn.execute("UPDATE students SET is_banned=0, ban_reason=NULL, student_number=COALESCE(banned_original_number,student_number), banned_original_number=NULL WHERE id=?",(student_id,))
    conn.commit()
    return {"ok":True,"banned":body.banned}

@router.post("/api/teacher/summaries/{summary_id}/review")
def review_summary(summary_id: int, body: SummaryReviewIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    row = conn.execute("""SELECT sm.id FROM student_summaries sm JOIN sessions s ON s.id=sm.session_id
        JOIN courses c ON c.id=s.course_id WHERE sm.id=? AND c.teacher_id=?""", (summary_id, teacher["id"])).fetchone()
    if not row:
        raise err(404, "خلاصه پیدا نشد.", "not_found")
    conn.execute("UPDATE student_summaries SET status=?,review_note=?,reviewed_at=?,reviewed_by=? WHERE id=?",
        (body.status, body.review_note.strip() or None, now(), teacher["id"], summary_id))
    conn.commit()
    return {"ok": True, "status": body.status}

@router.get("/api/teacher/me")
def teacher_me(teacher=Depends(current_teacher)):
    return {"username":teacher["username"],"is_admin":bool(teacher["is_admin"])}
