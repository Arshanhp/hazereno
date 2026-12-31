"""HTTP router for the sessions domain. Business helpers are imported from common/service modules."""
from fastapi import APIRouter
from services.absence_excuses import review_excuse, AbsenceExcuseError
from services.session_lifecycle import close_session_and_record_absences
from common import *
from common import _own_session, _telegram_call

router = APIRouter()

@router.get("/api/teacher/sessions/{session_id}")
def session_detail(session_id: int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    s = _own_session(conn, teacher["id"], session_id)
    present = conn.execute(
        """SELECT a.timestamp, a.distance, a.face_similarity, a.gps_accuracy, a.photo_path, a.status, a.method, a.manual_reason,
                  st.id AS student_id, COALESCE(st.banned_original_number,st.student_number) AS student_number, st.first_name, st.last_name
           FROM attendance a JOIN students st ON st.id = a.student_id
           WHERE a.session_id = ? ORDER BY a.timestamp""",
        (session_id,),
    ).fetchall()
    attempts = conn.execute(
        """SELECT p.timestamp, p.reason, p.face_similarity, p.distance,
                  COALESCE(st.banned_original_number,st.student_number) AS student_number, st.first_name, st.last_name
           FROM attempts p JOIN students st ON st.id = p.student_id
           WHERE p.session_id = ? ORDER BY p.timestamp DESC LIMIT 60""",
        (session_id,),
    ).fetchall()
    roster_rows = conn.execute("SELECT student_number,first_name,last_name,status,timestamp,method,manual_reason FROM roster_attendance WHERE session_id=?",(session_id,)).fetchall()
    missing_roster = conn.execute("""SELECT r.student_number,r.first_name,r.last_name,'absent' status,0 timestamp,'roster' method,'در دفتر ثبت شده اما حضور ثبت نشده' manual_reason
      FROM course_roster r LEFT JOIN students st ON st.student_number=r.student_number
      LEFT JOIN attendance a ON a.session_id=? AND a.student_id=st.id
      LEFT JOIN roster_attendance ra ON ra.session_id=? AND ra.student_number=r.student_number
      WHERE r.course_id=? AND a.id IS NULL AND ra.id IS NULL ORDER BY r.student_number""",(session_id,session_id,s["course_id"])).fetchall()
    roster_rows = list(roster_rows) + list(missing_roster)
    t = now()
    present_items = [
        {"student_id": r["student_id"], "student_number": r["student_number"],
         "name": f'{r["first_name"]} {r["last_name"]}', "time": fmt_jalali(r["timestamp"]),
         "distance": round(r["distance"]) if r["distance"] is not None else None, "similarity": round(r["face_similarity"], 3) if r["face_similarity"] is not None else None,
         "has_photo": bool(r["photo_path"]), "status": r["status"], "method": r["method"],
         "manual_reason": r["manual_reason"]} for r in present
    ]
    present_items.extend([{ "student_id": None, "student_number": r["student_number"],
        "name": f'{r["first_name"]} {r["last_name"]}', "time": fmt_jalali(r["timestamp"]) if r["timestamp"] else "—",
        "distance": None, "similarity": None, "has_photo": False, "status": r["status"],
        "method": r["method"], "manual_reason": r["manual_reason"]} for r in roster_rows])
    present_items.sort(key=lambda x: x["student_number"])
    present_count = sum(1 for x in present_items if x["status"] in ("present", "late"))
    return {
        "session": {
            "id": s["id"], "course_id": s["course_id"], "course_name": s["course_name"], "session_code": s["session_code"],
            "gps_required": bool(s["gps_required"]), "radius": s["radius"], "active": bool(s["is_active"]) and s["end_time"] > t,
            "has_class_photo": bool(s["class_photo_path"]),
            "start": fmt_jalali(s["start_time"]),
            "remaining_seconds": max(0, s["end_time"] - t) if s["is_active"] else 0,
        },
        "count": present_count,
        "total_records": len(present_items),
        "present": present_items,
        "attempts": [
            {
                "student_number": r["student_number"], "name": f'{r["first_name"]} {r["last_name"]}',
                "time": fmt_jalali(r["timestamp"]), "reason": REASONS.get(r["reason"], r["reason"]),
                "similarity": None if r["face_similarity"] is None else round(r["face_similarity"], 3),
                "distance": None if r["distance"] is None else round(r["distance"]),
            }
            for r in attempts
        ],
    }

@router.post("/api/teacher/sessions/{session_id}/end")
def end_session(session_id: int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    session = _own_session(conn, teacher["id"], session_id)
    try:
        absence_counts = close_session_and_record_absences(
            conn, session_id=session_id, course_id=session["course_id"], timestamp=now(),
            telegram_send=_telegram_call,
        )
    except ValueError as exc:
        raise err(404, str(exc), "not_found")
    report = conn.execute(
        """SELECT COALESCE(NULLIF(c.channel_chat_id,''),NULLIF(s.report_chat_id,'')) report_chat_id,
                  s.publish_mode,c.name
           FROM sessions s JOIN courses c ON c.id=s.course_id WHERE s.id=?""",
        (session_id,),
    ).fetchone()
    if report and report["report_chat_id"] and report["publish_mode"] in ("final", "both"):
        attendance_stats = conn.execute(
            """SELECT
                 SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) present,
                 SUM(CASE WHEN status='absent' THEN 1 ELSE 0 END) absent,
                 SUM(CASE WHEN status='excused_absence' THEN 1 ELSE 0 END) excused
               FROM attendance WHERE session_id=?""",
            (session_id,),
        ).fetchone()
        roster_stats = conn.execute(
            """SELECT SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) present,
                      SUM(CASE WHEN status='absent' THEN 1 ELSE 0 END) absent
               FROM roster_attendance WHERE session_id=?""",
            (session_id,),
        ).fetchone()
        present_count = (attendance_stats["present"] or 0) + (roster_stats["present"] or 0)
        absent_count = (attendance_stats["absent"] or 0) + (roster_stats["absent"] or 0)
        excused_count = attendance_stats["excused"] or 0
        try:
            _telegram_call(
                "sendMessage", chat_id=report["report_chat_id"],
                text=(f"📊 گزارش پایان جلسه\nدرس: {report['name']}\nحاضر/تأخیر: {present_count}"
                      f"\nغیبت موجه: {excused_count}\nغیبت ثبت‌شده: {absent_count}\nزمان: {fmt_jalali(now())}"),
            )
        except Exception as exc:
            print("final report failed", str(exc)[:200], flush=True)
    return {"ok": True, **absence_counts}

@router.get("/api/teacher/sessions/{session_id}/settings")
def get_session_settings(session_id: int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    s=_own_session(conn, teacher["id"], session_id)
    keys=("gps_required","gps_skip_allowed","latitude","longitude","radius","roster_enabled","voice_message_enabled","summary_enabled","publish_audio","report_chat_id","publish_mode","retention_days")
    return {k:s[k] for k in keys}

@router.patch("/api/teacher/sessions/{session_id}/settings")
def set_session_settings(session_id: int, body: SessionSettingsIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    _own_session(conn, teacher["id"], session_id)
    vals=body.model_dump(exclude_unset=True)
    for key in ("latitude","longitude","radius"):
        if key in vals and vals[key] is None: vals.pop(key)
    if not vals: return {"ok":True}
    if vals.get("gps_required"):
        current=conn.execute("SELECT latitude,longitude FROM sessions WHERE id=?",(session_id,)).fetchone()
        lat=vals.get("latitude",current["latitude"]); lon=vals.get("longitude",current["longitude"])
        if lat is None or lon is None or (lat == 0 and lon == 0):
            raise err(400,"برای فعال‌کردن GPS باید مختصات واقعی کلاس را ذخیره کنی.","gps_coordinates_required")
    allowed=list(vals.keys())
    sql="UPDATE sessions SET "+", ".join(f"{k}=?" for k in allowed)+" WHERE id=?"
    conn.execute(sql, [int(vals[k]) if isinstance(vals[k],bool) else vals[k] for k in allowed]+[session_id]); conn.commit()
    return {"ok":True}

@router.post("/api/teacher/sessions/{session_id}/manual-attendance")
def manual_attendance(session_id:int, body:ManualAttendanceIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    s=_own_session(conn,teacher["id"],session_id)
    st=None
    number=norm_digits(body.student_number) if body.student_number else None
    if body.student_id is not None:
        st=conn.execute("SELECT id,student_number,first_name,last_name FROM students WHERE id=?",(body.student_id,)).fetchone()
        if not st: raise err(404,"دانشجو پیدا نشد.","not_found")
        number=st["student_number"]
    elif number:
        st=conn.execute("SELECT id,student_number,first_name,last_name FROM students WHERE student_number=?",(number,)).fetchone()
    else:
        raise err(400,"شماره دانشجویی لازم است.","student_number_required")

    if st:
        # Registered students can be manually marked by student number directly.
        # This creates the attendance row used by the student's "My classes" view.
        # Store all 3 statuses, including absence, so the final report remains auditable.
        conn.execute("""INSERT INTO attendance(session_id,student_id,timestamp,status,method,manual_reason)
          VALUES(?,?,?,?,?,?) ON CONFLICT(session_id,student_id) DO UPDATE SET timestamp=excluded.timestamp,
          status=excluded.status,method='manual',manual_reason=excluded.manual_reason""",
          (session_id,st["id"],now(),body.status,"manual",body.reason.strip()))
    else:
        roster=conn.execute("SELECT student_number,first_name,last_name FROM course_roster WHERE course_id=? AND student_number=?",(s["course_id"],number)).fetchone()
        if not roster:
            raise err(404,"دانشجو در سامانه ثبت‌نام نکرده و در دفتر این درس هم نیست؛ ابتدا او را به دفتر درس اضافه کن.","not_in_roster")
        conn.execute("""INSERT INTO roster_attendance(session_id,student_number,first_name,last_name,status,timestamp,method,manual_reason)
          VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(session_id,student_number) DO UPDATE SET first_name=excluded.first_name,
          last_name=excluded.last_name,status=excluded.status,timestamp=excluded.timestamp,method='manual',manual_reason=excluded.manual_reason""",
          (session_id,roster["student_number"],roster["first_name"],roster["last_name"],body.status,now(),"manual",body.reason.strip()))
    conn.commit()
    if st and body.status == "absent":
        # Send a single initial absence prompt; in-app storage is independent of Telegram availability.
        already_prompted=conn.execute("SELECT 1 FROM student_notifications WHERE student_id=? AND session_id=? AND kind='absence_excuse_prompt' LIMIT 1",(st["id"],session_id)).fetchone()
        if not already_prompted:
            course=conn.execute("SELECT c.name,s.session_code FROM courses c JOIN sessions s ON s.course_id=c.id WHERE s.id=?",(session_id,)).fetchone()
            notice=f"برای جلسهٔ درس «{course['name']}» غایب ثبت شدی. اگر دلیل موجه داری، از بخش پیام‌های برنامه برای همین جلسه دلیل بنویس. شناسه جلسه: {session_id}"
            notify_student(conn,student_id=st["id"],telegram_id=conn.execute("SELECT telegram_id FROM students WHERE id=?",(st["id"],)).fetchone()[0],session_id=session_id,kind="absence_excuse_prompt",body=notice,created_at=now(),telegram_send=_telegram_call)
            conn.commit()
    return {"ok":True,"student_number":number,"status":body.status}


@router.get("/api/teacher/sessions/{session_id}/display-code")
def session_display_code(session_id:int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    session=_own_session(conn,teacher["id"],session_id)
    rotation=get_course_feature_settings(conn,session["course_id"],"rotating_code")
    stamp=now(); interval=rotation["interval_seconds"]
    if rotation["enabled"]:
        current=code_for(session["rotating_secret"],stamp,interval)
        previous=code_for(session["rotating_secret"],stamp-interval,interval)
        return {"rotation_enabled":True,"current_code":current,"previous_code":previous,"interval_seconds":interval,"seconds_until_rotation":interval-(stamp%interval),"validity_note":"سرور کد فعلی و کد بازهٔ قبلی را می‌پذیرد."}
    return {"rotation_enabled":False,"current_code":session["session_code"],"previous_code":None,"interval_seconds":interval,"seconds_until_rotation":None}


@router.get("/api/teacher/sessions/{session_id}/absence-excuses")
def list_absence_excuses(session_id:int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    _own_session(conn,teacher["id"],session_id)
    rows=conn.execute("""SELECT e.id,e.reason,e.status,e.created_at,e.reviewed_at,e.review_note,
        st.id student_id,st.student_number,st.first_name,st.last_name FROM absence_excuses e
        JOIN students st ON st.id=e.student_id WHERE e.session_id=? ORDER BY CASE e.status WHEN 'pending' THEN 0 ELSE 1 END,e.created_at DESC""",(session_id,)).fetchall()
    return [{**dict(r),"created":fmt_jalali(r["created_at"]),"reviewed":fmt_jalali(r["reviewed_at"]) if r["reviewed_at"] else None} for r in rows]


@router.post("/api/teacher/absence-excuses/{excuse_id}/review")
def review_absence_excuse(excuse_id:int, body:AbsenceExcuseReviewIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    try:
        return review_excuse(conn, teacher_id=teacher["id"], excuse_id=excuse_id, decision=body.status,
                             review_note=body.review_note, timestamp=now(), telegram_send=_telegram_call)
    except AbsenceExcuseError as exc:
        raise err(exc.status_code, exc.message, exc.code)
