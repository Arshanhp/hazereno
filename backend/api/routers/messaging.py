"""HTTP router for the messaging domain. Business helpers are imported from common/service modules."""
from fastapi import APIRouter
from common import *
from common import _notify_channel, _own_session, _telegram_call

router = APIRouter()

@router.post("/api/voice/submit/{session_code}")
async def submit_voice(session_code:str,file:UploadFile=File(...),consent:bool=Form(False),user=Depends(current_tg_user),conn=Depends(get_conn)):
    """Store an optional explanatory voice message; never computes speaker similarity or attendance."""
    st=require_student(conn,user["id"]); session=find_active_session(conn,session_code)
    if not consent: raise err(400,"برای ارسال ویس توضیحی باید رضایت صریح بدهی.","no_audio_consent")
    if not session: raise err(404,"جلسه فعال نیست.","no_session")
    if not session["voice_message_enabled"]: raise err(403,"ارسال ویس برای این جلسه فعال نیست.","disabled")
    mime=(file.content_type or "").split(";")[0].strip().lower()
    if mime not in {"audio/webm","audio/ogg","audio/opus","audio/mp4","audio/mpeg","audio/wav","application/octet-stream"}:
        raise err(415,"فرمت صوتی پشتیبانی نمی‌شود.","bad_audio")
    raw=await file.read(5*1024*1024+1)
    if not raw or len(raw)>5*1024*1024: raise err(413,"حداکثر حجم ویس ۵ مگابایت است.","audio_too_large")
    ext="webm" if "webm" in mime else "ogg" if "ogg" in mime or "opus" in mime else "audio"
    os.makedirs(audio_dir(), exist_ok=True)
    name=f"submission-{session['id']}-{st['id']}-{uuid.uuid4().hex}.{ext}"; path=os.path.join(audio_dir(),name)
    with open(path,"wb") as f:f.write(raw)
    timestamp=now()
    conn.execute("INSERT INTO voice_submissions(session_id,student_id,audio_path,kind,status,created_at) VALUES(?,?,?,'message','pending',?)",
        (session["id"],st["id"],name,timestamp));conn.commit()
    attended=conn.execute("SELECT 1 FROM attendance WHERE session_id=? AND student_id=?",(session["id"],st["id"])).fetchone()
    settings=conn.execute("SELECT publish_audio FROM sessions WHERE id=?",(session["id"],)).fetchone()
    if attended and settings and settings["publish_audio"]:
        try: _notify_channel(conn,session["id"],st["id"],"voice_message",audio_path=name)
        except Exception as exc: print("voice message publish failed",str(exc)[:200],flush=True)
    conn.execute("INSERT INTO student_notifications(student_id,session_id,kind,body,created_at) VALUES(?,?,?,?,?)",
        (st["id"],session["id"],"voice_submitted","ویس توضیحی شما برای بررسی استاد ارسال شد.",timestamp));conn.commit()
    return {"ok":True,"status":"pending_review","message":"ویس توضیحی برای بررسی استاد ارسال شد؛ هیچ امتیاز شباهت صدا محاسبه نمی‌شود."}

@router.post("/api/summary/submit/{session_code}")
def submit_summary(session_code: str, body: StudentSummaryIn, user=Depends(current_tg_user), conn=Depends(get_conn)):
    student = require_student(conn, user["id"])
    session = find_active_session(conn, session_code)
    if not session:
        raise err(404, "جلسه فعال نیست.", "no_session")
    if not session["summary_enabled"]:
        raise err(403, "ارسال خلاصه برای این جلسه فعال نشده است.", "summary_disabled")
    timestamp = now()
    conn.execute("""INSERT INTO student_summaries(session_id,student_id,body,created_at,status,review_note,reviewed_at,reviewed_by)
        VALUES(?,?,?,?,'pending',NULL,NULL,NULL)
        ON CONFLICT(session_id,student_id) DO UPDATE SET body=excluded.body,created_at=excluded.created_at,
        status='pending',review_note=NULL,reviewed_at=NULL,reviewed_by=NULL""",
        (session["id"], student["id"], body.body, timestamp))
    conn.commit()
    return {"ok": True, "status": "pending", "message": "خلاصه ذخیره شد و برای بررسی استاد در دسترس است."}

@router.get("/api/teacher/sessions/{session_id}/summaries")
def list_summaries(session_id: int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    _own_session(conn, teacher["id"], session_id)
    rows = conn.execute("""SELECT sm.id,sm.body,sm.status,sm.review_note,sm.created_at,sm.reviewed_at,
        st.id student_id,st.student_number,st.first_name,st.last_name
        FROM student_summaries sm JOIN students st ON st.id=sm.student_id
        WHERE sm.session_id=? ORDER BY CASE sm.status WHEN 'pending' THEN 0 ELSE 1 END,sm.created_at DESC""", (session_id,)).fetchall()
    status_fa = {"pending":"در انتظار بررسی", "reviewed":"بررسی شد", "needs_revision":"نیازمند بازبینی"}
    return [{**dict(row), "status_label": status_fa.get(row["status"], row["status"]),
             "created": fmt_jalali(row["created_at"])} for row in rows]

@router.get("/api/teacher/sessions/{session_id}/voice-submissions")
def list_voice_submissions(session_id:int,teacher=Depends(current_teacher),conn=Depends(get_conn)):
    _own_session(conn,teacher["id"],session_id)
    rows=conn.execute("SELECT v.id,v.kind,v.status,v.created_at,st.id student_id,st.student_number,st.first_name,st.last_name FROM voice_submissions v JOIN students st ON st.id=v.student_id WHERE v.session_id=? ORDER BY v.created_at DESC",(session_id,)).fetchall()
    return [dict(r) for r in rows]

@router.get("/api/teacher/voice/{submission_id}/audio")
def get_voice_audio(submission_id:int,teacher=Depends(current_teacher),conn=Depends(get_conn)):
    r=conn.execute("SELECT v.audio_path,s.course_id FROM voice_submissions v JOIN sessions s ON s.id=v.session_id JOIN courses c ON c.id=s.course_id WHERE v.id=? AND c.teacher_id=?",(submission_id,teacher["id"])).fetchone()
    if not r: raise err(404,"ویس پیدا نشد.","not_found")
    path=os.path.realpath(os.path.join(audio_dir(),os.path.basename(r["audio_path"])))
    if not os.path.isfile(path): raise err(404,"فایل پیدا نشد.","not_found")
    return FileResponse(path,media_type="audio/webm",headers={"Cache-Control":"private, no-store"})

@router.post("/api/teacher/voice/{submission_id}/review")
def review_voice(submission_id:int,body:VoiceReviewIn,teacher=Depends(current_teacher),conn=Depends(get_conn)):
    row=conn.execute("SELECT v.id,v.student_id,v.session_id,st.telegram_id FROM voice_submissions v JOIN sessions s ON s.id=v.session_id JOIN courses c ON c.id=s.course_id JOIN students st ON st.id=v.student_id WHERE v.id=? AND c.teacher_id=?",(submission_id,teacher["id"])).fetchone()
    if not row: raise err(404,"ویس پیدا نشد.","not_found")
    review_status=body.status
    conn.execute("UPDATE voice_submissions SET status=? WHERE id=?",(review_status,submission_id))
    message="ویس توضیحی شما توسط استاد بررسی شد." if review_status=="reviewed" else "ویس توضیحی شما توسط استاد رد شد."
    notify_student(conn,student_id=row["student_id"],telegram_id=row["telegram_id"],session_id=row["session_id"],kind="voice_review",body=message,created_at=now(),telegram_send=_telegram_call)
    conn.commit(); return {"ok":True,"status":review_status}

@router.post("/api/teacher/students/by-number/{student_number}/message")
def message_student(student_number:str,body:MessageIn,teacher=Depends(current_teacher),conn=Depends(get_conn)):
    st=conn.execute("SELECT * FROM students WHERE student_number=?",(norm_digits(student_number),)).fetchone()
    if not st: raise err(404,"دانشجو پیدا نشد.","not_found")
    owns=conn.execute("""SELECT 1 FROM attendance a JOIN sessions s ON s.id=a.session_id JOIN courses c ON c.id=s.course_id WHERE a.student_id=? AND c.teacher_id=?
      UNION SELECT 1 FROM course_roster r JOIN courses c ON c.id=r.course_id WHERE r.student_number=? AND c.teacher_id=? LIMIT 1""",(st["id"],teacher["id"],st["student_number"],teacher["id"])).fetchone()
    if not owns: raise err(404,"این دانشجو در کلاس‌های شما نیست.","not_found")
    if not st["telegram_id"]: raise err(400,"شناسه تلگرام دانشجو در دسترس نیست.","no_telegram")
    try: _telegram_call("sendMessage",chat_id=st["telegram_id"],text=body.body)
    except Exception: raise err(502,"ارسال پیام ناموفق بود؛ دانشجو باید ربات را Start کرده باشد.","telegram_failed")
    conn.execute("INSERT INTO student_messages(teacher_id,student_id,body,created_at) VALUES(?,?,?,?)",(teacher["id"],st["id"],body.body,now()));conn.commit()
    return {"ok":True}

@router.post("/api/teacher/courses/{course_id}/message")
def message_course(course_id:int,body:MessageIn,teacher=Depends(current_teacher),conn=Depends(get_conn)):
    c=conn.execute("SELECT id FROM courses WHERE id=? AND teacher_id=?",(course_id,teacher["id"])).fetchone()
    if not c: raise err(404,"درس پیدا نشد.","not_found")
    rows=conn.execute("SELECT DISTINCT st.id,st.telegram_id FROM students st JOIN course_roster r ON r.student_number=st.student_number WHERE r.course_id=? AND st.telegram_id IS NOT NULL UNION SELECT DISTINCT st.id,st.telegram_id FROM students st JOIN attendance a ON a.student_id=st.id JOIN sessions s ON s.id=a.session_id WHERE s.course_id=? AND st.telegram_id IS NOT NULL",(course_id,course_id)).fetchall()
    sent=0
    for r in rows:
        try: _telegram_call("sendMessage",chat_id=r["telegram_id"],text=body.body); sent+=1
        except Exception: pass
    conn.execute("INSERT INTO student_messages(teacher_id,course_id,body,created_at) VALUES(?,?,?,?)",(teacher["id"],course_id,body.body,now()));conn.commit()
    return {"ok":True,"sent":sent,"total":len(rows)}

@router.put("/api/teacher/courses/{course_id}/channel")
def set_course_channel(course_id:int, body:CourseChannelIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    c=conn.execute("SELECT id FROM courses WHERE id=? AND teacher_id=?",(course_id,teacher["id"])).fetchone()
    if not c: raise err(404,"درس پیدا نشد.","not_found")
    chat=(body.chat_id or "").strip() or None
    title=(body.title or "").strip() or None
    conn.execute("UPDATE courses SET channel_chat_id=?,channel_title=? WHERE id=?",(chat,title,course_id));conn.commit()
    return {"ok":True,"chat_id":chat,"title":title}

@router.get("/api/teacher/courses/{course_id}/channel")
def get_course_channel(course_id:int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    c=conn.execute("SELECT id,channel_chat_id,channel_title FROM courses WHERE id=? AND teacher_id=?",(course_id,teacher["id"])).fetchone()
    if not c: raise err(404,"درس پیدا نشد.","not_found")
    return {"chat_id":c["channel_chat_id"],"title":c["channel_title"]}

@router.post("/api/teacher/courses/{course_id}/channel/message")
def message_course_channel(course_id:int, body:MessageIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    c=conn.execute("SELECT channel_chat_id FROM courses WHERE id=? AND teacher_id=?",(course_id,teacher["id"])).fetchone()
    if not c: raise err(404,"درس پیدا نشد.","not_found")
    if not c["channel_chat_id"]: raise err(400,"ابتدا کانال اختصاصی این درس را تنظیم کن.","channel_missing")
    try: _telegram_call("sendMessage",chat_id=c["channel_chat_id"],text=body.body)
    except Exception: raise err(502,"ارسال پیام به کانال ناموفق بود؛ شناسه کانال و مدیر بودن ربات را بررسی کن.","telegram_failed")
    return {"ok":True}
