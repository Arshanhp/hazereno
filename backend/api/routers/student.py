"""HTTP router for the student domain. Business helpers are imported from common/service modules."""
from fastapi import APIRouter
from services.face_recognition import supported_models, dimensions_for
from services.face_models import model_contract
from services.model_assets import active_asset
from fastapi.responses import JSONResponse
from services.absence_excuses import create_excuse, AbsenceExcuseError
from services.attendance import challenge_result_matches, record_attendance, DuplicateAttendance
from common import *
from common import _notify_channel, _reject, _remove_student_media, _save_photo, _student_media_paths, _telegram_call

router = APIRouter()

@router.get("/api/health")
def health():
    return {"status": "ok"}

@router.get("/api/ready")
def readiness():
    """Report whether the configured encoder asset is present."""
    try:
        available = active_asset().is_file() and active_asset().stat().st_size > 0
    except (OSError, ValueError):
        available = False
    return JSONResponse({"status": "ready" if available else "model_missing"},
                        status_code=200 if available else 503)

@router.get("/api/face-model")
def active_face_model():
    """Public inference contract. Model weights are served from the same origin."""
    model = model_contract(config.FACE_MODEL_ID)
    asset = active_asset()
    try:
        installed = asset.is_file() and asset.stat().st_size > 0
    except OSError:
        installed = False
    return {"id": config.FACE_MODEL_ID, "label": model["label"], "installed": installed,
            "url": "/models/face/" + model["file"], "dimensions": model["dimensions"],
            "normalization": model["normalization"], "sha256": config.FACE_MODEL_SHA256 or None}

@router.get("/api/me")
def me(user=Depends(current_tg_user), conn=Depends(get_conn)):
    st = get_student(conn, user["id"])
    if st and st["is_banned"]:
        raise err(403, "این حساب مسدود شده است.", "banned")
    if not st:
        return {"registered": False, "telegram_name": user.get("first_name", "")}
    return {
        "registered": True,
        "student": {
            "student_number": st["student_number"],
            "first_name": st["first_name"],
            "last_name": st["last_name"],
        },
    }

@router.get("/api/face-reference")
def face_reference(user=Depends(current_tg_user), conn=Depends(get_conn)):
    """Return only the current student's feature vector for an on-device pre-check; no reference photo is stored or returned."""
    student = require_student(conn, user["id"])
    row = conn.execute("SELECT embedding,model_name,dimensions,embeddings FROM face_profiles WHERE student_id=?", (student["id"],)).fetchone()
    if not row:
        return {"requires_reregistration": True, "reason": "no_profile", "model_name": config.FACE_MODEL_ID}
    if row["model_name"] != config.FACE_MODEL_ID:
        return {"requires_reregistration": True, "reason": "model_changed", "old_model": row["model_name"], "model_name": config.FACE_MODEL_ID}
    try:
        embeddings = json.loads(row["embeddings"] or "[]")
        if not embeddings:
            embeddings = [json.loads(row["embedding"])]
        embeddings = [validate_embedding(v) for v in embeddings]
        if any(len(v) != row["dimensions"] for v in embeddings):
            raise ValueError("dimension mismatch")
    except (ValueError, TypeError, json.JSONDecodeError):
        return {"requires_reregistration": True, "reason": "profile_corrupt", "model_name": config.FACE_MODEL_ID}
    return {"requires_reregistration": False, "face_embeddings": embeddings, "face_model": row["model_name"],
            "dimensions": row["dimensions"], "threshold": threshold_for(row["model_name"])}


@router.post("/api/face-reference")
def refresh_face_reference(body: FaceRefreshIn, user=Depends(current_tg_user), conn=Depends(get_conn)):
    """Replace only face samples after an explicit in-device re-enrollment; preserve student history."""
    st=require_student(conn,user["id"])
    if not body.consent:
        raise err(400,"برای ذخیره نمونه‌های مرجع باید رضایت بدهی.","no_consent")
    if body.face_model != config.FACE_MODEL_ID or body.face_model not in supported_models():
        raise err(400,"نسخهٔ مدل چهره معتبر نیست؛ صفحه را تازه کن.","face_model_mismatch")
    dimensions=len(body.face_embeddings[0])
    if any(len(v)!=dimensions for v in body.face_embeddings):
        raise err(400,"ابعاد نمونه‌های چهره یکسان نیست.","face_dimensions")
    if dimensions != dimensions_for(body.face_model):
        raise err(400,"ابعاد بردار با تنظیمات مدل انتخاب‌شده مطابقت ندارد.","face_dimensions")
    stamp=now(); encoded=[[round(float(x),8) for x in validate_embedding(v)] for v in body.face_embeddings]
    first=json.dumps(encoded[0],separators=(",",":")); all_json=json.dumps(encoded,separators=(",",":"))
    conn.execute("""INSERT INTO face_profiles(student_id,embedding,created_at,model_name,dimensions,embeddings)
        VALUES(?,?,?,?,?,?) ON CONFLICT(student_id) DO UPDATE SET embedding=excluded.embedding,created_at=excluded.created_at,
        model_name=excluded.model_name,dimensions=excluded.dimensions,embeddings=excluded.embeddings""",
        (st["id"],first,stamp,body.face_model,dimensions,all_json))
    conn.commit()
    return {"ok":True,"model_name":body.face_model,"dimensions":dimensions,"samples":len(encoded)}

@router.get("/api/my-classes")
def my_classes(user=Depends(current_tg_user), conn=Depends(get_conn)):
    """Only show courses/sessions this student is rostered in or has attendance history for."""
    st = require_student(conn, user["id"])
    rows = conn.execute("""SELECT c.id course_id,c.name course_name,c.course_code,
        s.id session_id,s.session_code,s.start_time,s.end_time,s.is_active,
        COALESCE(a.status,ra.status,CASE WHEN EXISTS(SELECT 1 FROM course_roster cr2 WHERE cr2.course_id=c.id AND cr2.student_number=?)
          THEN CASE WHEN s.is_active=1 THEN 'not_marked' ELSE 'absent' END ELSE 'not_marked' END) status,
        COALESCE(a.method,ra.method,'') method
      FROM courses c LEFT JOIN sessions s ON s.course_id=c.id
      LEFT JOIN attendance a ON a.session_id=s.id AND a.student_id=?
      LEFT JOIN roster_attendance ra ON ra.session_id=s.id AND ra.student_number=?
      WHERE EXISTS(SELECT 1 FROM course_roster cr WHERE cr.course_id=c.id AND cr.student_number=?)
         OR EXISTS(SELECT 1 FROM attendance ax JOIN sessions sx ON sx.id=ax.session_id WHERE sx.course_id=c.id AND ax.student_id=?)
      ORDER BY s.start_time DESC,c.name LIMIT 100""",
      (st["student_number"],st["id"],st["student_number"],st["student_number"],st["id"])).fetchall()
    items=[]
    stamp=now()
    for row in rows:
        item=dict(row)
        rotation=get_course_feature_settings(conn,item["course_id"],"rotating_code")
        item["rotating_code_enabled"]=bool(rotation["enabled"])
        item["rotating_code_interval_seconds"]=rotation["interval_seconds"]
        item["session_active"]=bool(item.get("is_active")) and item.get("end_time") is not None and item["end_time"]>stamp
        if not item["session_active"] and item.get("status") == "not_marked":
            item["status"] = "absent"
        if item["rotating_code_enabled"]:
            item["session_code"]=None
        items.append(item)
    return items

@router.delete("/api/profile")
def delete_own_profile(user=Depends(current_tg_user), conn=Depends(get_conn)):
    """حذف ثبت‌نام، بردار مرجع، حضورها، چالش‌ها و عکس‌های ذخیره‌شده برای همان کاربر."""
    student = get_student(conn, user["id"])
    if not student:
        return {"ok": True, "message": "حساب از قبل ثبت‌نام نداشت."}
    photo_paths, audio_paths = _student_media_paths(conn, student["id"])
    conn.execute("DELETE FROM students WHERE id = ?", (student["id"],))
    conn.commit()
    _remove_student_media(photo_paths, audio_paths)
    return {"ok": True, "message": "اطلاعات ثبت‌نام، بردار چهره، حضورها و عکس‌ها حذف شد."}

@router.post("/api/register")
def register(body: RegisterIn, user=Depends(current_tg_user), conn=Depends(get_conn)):
    if not body.consent:
        raise err(400, "برای ثبت‌نام باید با ذخیره بردار ویژگی چهره موافقت کنی.", "no_consent")
    existing = conn.execute("SELECT is_banned FROM students WHERE telegram_id=?", (user["id"],)).fetchone()
    if existing and existing["is_banned"]:
        raise err(403, "این حساب مسدود شده است؛ با استاد تماس بگیر.", "banned")
    number = norm_digits(body.student_number)
    if not re.fullmatch(r"\d{3,20}", number):
        raise err(400, "شماره دانشجویی باید فقط عدد باشد.", "bad_number")
    if get_student(conn, user["id"]):
        raise err(409, "این حساب تلگرام قبلاً ثبت‌نام کرده است.", "exists")
    if conn.execute("SELECT 1 FROM students WHERE student_number = ?", (number,)).fetchone():
        raise err(409, "این شماره دانشجویی قبلاً با حساب دیگری ثبت شده است.", "number_taken")

    if body.face_model != config.FACE_MODEL_ID or body.face_model not in supported_models():
        raise err(400,"نسخهٔ مدل چهره معتبر نیست؛ صفحه را تازه کن.","face_model_mismatch")
    dimensions=len(body.face_embeddings[0])
    if any(len(v)!=dimensions for v in body.face_embeddings):
        raise err(400,"ابعاد نمونه‌های چهره یکسان نیست.","face_dimensions")
    if dimensions != dimensions_for(body.face_model):
        raise err(400,"ابعاد بردار با تنظیمات مدل انتخاب‌شده مطابقت ندارد.","face_dimensions")
    t = now()
    try:
        cur = conn.execute(
            """INSERT INTO students (telegram_id, student_number, first_name, last_name, username, created_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (user["id"], number, body.first_name.strip(), body.last_name.strip(), user.get("username"), t),
        )
        vectors=[[round(float(x), 8) for x in validate_embedding(v)] for v in body.face_embeddings]
        emb = json.dumps(vectors[0],separators=(",",":"))
        conn.execute(
            "INSERT INTO face_profiles (student_id, embedding, created_at, model_name, dimensions, embeddings) VALUES (?, ?, ?, ?, ?, ?)",
            (cur.lastrowid, emb, t, body.face_model, dimensions, json.dumps(vectors,separators=(",",":"))),
        )
        conn.commit()
    except sqlite3.IntegrityError:
        conn.rollback()
        raise err(409, "این شماره دانشجویی یا حساب تلگرام قبلاً ثبت شده است.", "duplicate")
    return {"ok": True}

@router.get("/api/session/{code}")
def session_info(code: str, user=Depends(current_tg_user), conn=Depends(get_conn)):
    st = require_student(conn, user["id"])
    if not lookup_limiter.allow(("lookup", user["id"])):
        raise err(429, "تلاش زیاد؛ کمی بعد دوباره امتحان کن.", "rate")
    s = find_active_session(conn, code)
    if not s:
        raise err(404, "جلسه‌ای با این کد فعال نیست.", "no_session")
    done = conn.execute(
        "SELECT 1 FROM attendance WHERE session_id = ? AND student_id = ?", (s["id"], st["id"])
    ).fetchone()
    return {
        "course_name": s["course_name"],
        "course_code": s["course_code"],
        "remaining_seconds": max(0, s["end_time"] - now()),
        "already_attended": bool(done),
        "gps_required": bool(s["gps_required"]),
        "gps_skip_allowed": bool(s["gps_skip_allowed"]),
        "voice_message_enabled": bool(s["voice_message_enabled"]),
        "rotating_code_enabled": bool(get_course_feature_settings(conn, s["course_id"], "rotating_code")["enabled"]),
        "rotating_code_interval_seconds": get_course_feature_settings(conn, s["course_id"], "rotating_code")["interval_seconds"],
        "summary_enabled": bool(s["summary_enabled"]),
    }

@router.post("/api/location-check")
def location_check(body: LocationIn, user=Depends(current_tg_user), conn=Depends(get_conn)):
    """بازخورد سریع به دانشجو قبل از آزمون؛ فاصله دقیق را برنمی‌گرداند."""
    require_student(conn, user["id"])
    if not lookup_limiter.allow(("loc", user["id"])):
        raise err(429, "تلاش زیاد؛ کمی بعد دوباره امتحان کن.", "rate")
    s = find_active_session(conn, body.session_code)
    if not s:
        raise err(404, "جلسه‌ای با این کد فعال نیست.", "no_session")
    if not s["gps_required"]:
        return {"within": True, "accuracy_ok": True, "max_accuracy": config.MAX_GPS_ACCURACY, "gps_required": False}
    dist = haversine_m(body.latitude, body.longitude, s["latitude"], s["longitude"])
    return {
        "gps_required": True,
        "within": dist <= s["radius"],
        "accuracy_ok": body.accuracy <= config.MAX_GPS_ACCURACY,
        "max_accuracy": config.MAX_GPS_ACCURACY,
    }

@router.post("/api/challenge")
def create_challenge(body: CodeIn, user=Depends(current_tg_user), conn=Depends(get_conn)):
    st = require_student(conn, user["id"])
    if not lookup_limiter.allow(("chal", user["id"])):
        raise err(429, "تلاش زیاد؛ کمی بعد دوباره امتحان کن.", "rate")
    s = find_active_session(conn, body.session_code)
    if not s:
        raise err(404, "جلسه‌ای با این کد فعال نیست.", "no_session")
    if conn.execute(
        "SELECT 1 FROM attendance WHERE session_id = ? AND student_id = ?", (s["id"], st["id"])
    ).fetchone():
        raise err(409, "حضور تو در این جلسه قبلاً ثبت شده است.", "already")

    t = now()
    cid = uuid.uuid4().hex
    fingers = secrets.randbelow(5) + 1
    direction = secrets.choice(["left", "right"])
    conn.execute(
        """INSERT INTO challenges (id, session_id, student_id, fingers, direction, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (cid, s["id"], st["id"], fingers, direction, t, t + config.CHALLENGE_TTL),
    )
    conn.commit()
    return {"challenge_id": cid, "fingers": fingers, "direction": direction, "ttl": config.CHALLENGE_TTL}

@router.post("/api/attendance")
def submit_attendance(body: AttendanceIn, user=Depends(current_tg_user), conn=Depends(get_conn)):
    st = require_student(conn, user["id"])
    if not attendance_limiter.allow(("att", user["id"])):
        raise err(429, "تلاش زیاد؛ کمی بعد دوباره امتحان کن.", "rate")

    ch = conn.execute("SELECT * FROM challenges WHERE id = ?", (body.challenge_id,)).fetchone()
    if not ch or ch["student_id"] != st["id"] or ch["used"]:
        raise err(400, "چالش نامعتبر است؛ از مرحله عکس کلاس دوباره شروع کن.", "bad_challenge")

    t = now()
    if t > ch["expires_at"]:
        _reject(conn, ch, "challenge_expired", "مهلت آزمون تمام شد؛ از مرحله عکس کلاس دوباره شروع کن.")
    if t - ch["created_at"] < config.CHALLENGE_MIN_SECONDS:
        _reject(conn, ch, "too_fast", "آزمون بیش از حد سریع انجام شد؛ دوباره امتحان کن.")

    conn.execute("UPDATE challenges SET attempts = attempts + 1 WHERE id = ?", (ch["id"],))
    conn.commit()
    if ch["attempts"] + 1 > config.CHALLENGE_MAX_ATTEMPTS:
        conn.execute("UPDATE challenges SET used = 1 WHERE id = ?", (ch["id"],))
        _reject(conn, ch, "too_many_attempts", "تعداد تلاش‌ها زیاد شد؛ از مرحله عکس کلاس دوباره شروع کن.")

    sess = conn.execute("SELECT * FROM sessions WHERE id = ?", (ch["session_id"],)).fetchone()
    if not sess or not sess["is_active"] or t > sess["end_time"]:
        _reject(conn, ch, "session_closed", "این جلسه بسته شده است.")

    if conn.execute(
        "SELECT 1 FROM attendance WHERE session_id = ? AND student_id = ?", (sess["id"], st["id"])
    ).fetchone():
        raise err(409, "حضور تو در این جلسه قبلاً ثبت شده است.", "already")

    if not challenge_result_matches(expected_fingers=ch["fingers"], expected_direction=ch["direction"],
                                    observed_fingers=body.fingers_count, observed_direction=body.head_direction):
        _reject(conn, ch, "liveness", "نتیجه شمارش انگشت یا جهت چرخش سر با چالش این جلسه مطابقت نداشت.")

    profile = conn.execute("SELECT embedding,model_name,dimensions,embeddings FROM face_profiles WHERE student_id = ?", (st["id"],)).fetchone()
    if not profile:
        raise err(403, "عکس مرجع چهره‌ات ثبت نشده است.", "no_profile")
    if profile["model_name"] != body.face_model or body.face_model != config.FACE_MODEL_ID:
        _reject(conn, ch, "face_model_mismatch", "مدل چهره عوض شده است؛ ابتدا چهره‌ات را دوباره ثبت کن.", retry=False)
    try:
        refs = json.loads(profile["embeddings"] or "[]") or [json.loads(profile["embedding"])]
        similarity, face_threshold = compare_samples(profile["model_name"], profile["dimensions"], refs, body.face_model, body.face_embedding)
    except (ValueError, TypeError, json.JSONDecodeError, FaceModelMismatch, InvalidEmbedding):
        _reject(conn, ch, "face_mismatch", "بردار چهره معتبر یا هم‌مدل نبود؛ چهره را دوباره ثبت کن.", retry=False)
    if similarity < face_threshold:
        _reject(conn, ch, "face_mismatch", "چهره با عکس مرجع تو مطابقت نداشت.", similarity=similarity)

    distance = None
    gps_accuracy = None
    gps_skipped = bool(body.gps_skip and sess["gps_skip_allowed"])
    if sess["gps_required"] and not gps_skipped:
        if body.latitude is None or body.longitude is None or body.accuracy is None:
            _reject(conn, ch, "gps_required", "این جلسه به موقعیت مکانی نیاز دارد.", similarity=similarity)
        if body.accuracy > config.MAX_GPS_ACCURACY:
            _reject(
                conn, ch, "gps_accuracy",
                f"دقت GPS کافی نیست ({body.accuracy:.0f} متر). نزدیک پنجره برو و دوباره موقعیت بگیر.",
                retry=True, similarity=similarity,
            )
        distance = haversine_m(body.latitude, body.longitude, sess["latitude"], sess["longitude"])
        gps_accuracy = body.accuracy
        if distance > sess["radius"]:
            _reject(
                conn, ch, "too_far", "به‌نظر می‌رسد داخل محدوده کلاس نیستی.",
                retry=True, similarity=similarity, distance=distance,
            )
    photo_path = None
    if config.REQUIRE_CLASS_PHOTO and not body.class_photo:
        _reject(conn, ch, "class_photo_required", "برای ثبت حضور، عکس محیط کلاس با دوربین پشت لازم است.", similarity=similarity)
    if body.class_photo:
        photo_path = _save_photo(body.class_photo, sess["id"], st["id"])

    try:
        record_attendance(conn, session_id=sess["id"], student_id=st["id"], timestamp=t,
            distance=distance, gps_accuracy=gps_accuracy, similarity=similarity, photo_path=photo_path,
            method="face_gps_skipped" if gps_skipped else "face",
            manual_reason="دانشجو به دلیل اختلال GPS و طبق اجازه استاد این مرحله را رد کرد." if gps_skipped else None)
    except DuplicateAttendance:
        conn.rollback()
        raise err(409, "حضور تو در این جلسه قبلاً ثبت شده است.", "already")
    conn.execute("UPDATE challenges SET used = 1 WHERE id = ?", (ch["id"],))
    conn.commit()
    # If the student submitted the optional general voice before the face/photo flow,
    # defer channel publication until attendance has a class photo to accompany it.
    queued_voice = conn.execute("""SELECT audio_path FROM voice_submissions
        WHERE session_id=? AND student_id=? AND status='pending'
          AND kind='message' AND created_at >= ?
        ORDER BY created_at DESC LIMIT 1""", (sess["id"], st["id"], t - 86400)).fetchone()
    try: _notify_channel(conn, sess["id"], st["id"], "face", audio_path=queued_voice["audio_path"] if queued_voice else None)
    except Exception: pass

    course = conn.execute("SELECT name FROM courses WHERE id = ?", (sess["course_id"],)).fetchone()
    return {
        "ok": True,
        "class_name": course["name"],
        "time": fmt_jalali(t),
        "distance": round(distance) if distance is not None else None,
        "gps_skipped": gps_skipped,
        "similarity": round(similarity, 3),
    }


@router.get("/api/messages")
def student_messages(user=Depends(current_tg_user), conn=Depends(get_conn)):
    st=require_student(conn,user["id"])
    notices=conn.execute("SELECT id,session_id,kind,body,created_at,read_at FROM student_notifications WHERE student_id=? ORDER BY created_at DESC LIMIT 100",(st["id"],)).fetchall()
    teacher_msgs=conn.execute("SELECT id,course_id,body,created_at FROM student_messages WHERE student_id=? ORDER BY created_at DESC LIMIT 100",(st["id"],)).fetchall()
    items=[]
    for r in notices:
        item={"id":r["id"],"source":"notification","session_id":r["session_id"],"kind":r["kind"],"body":r["body"],"created_at":r["created_at"],"read_at":r["read_at"]}
        if r["kind"]=="absence_excuse_prompt" and r["session_id"]:
            request=conn.execute("SELECT id,status,reason FROM absence_excuses WHERE session_id=? AND student_id=?",(r["session_id"],st["id"])).fetchone()
            if request: item["excuse_request"]={"id":request["id"],"status":request["status"],"reason":request["reason"]}
        items.append(item)
    items += [{"id":r["id"],"source":"teacher","course_id":r["course_id"],"kind":"teacher_message","body":r["body"],"created_at":r["created_at"],"read_at":None} for r in teacher_msgs]
    items.sort(key=lambda x:x["created_at"],reverse=True)
    return items[:100]


@router.post("/api/absences/{session_id}/excuse")
def submit_absence_excuse(session_id:int, body:AbsenceExcuseIn, user=Depends(current_tg_user), conn=Depends(get_conn)):
    st=require_student(conn,user["id"])
    try:
        return create_excuse(conn, student_id=st["id"], telegram_id=user["id"], session_id=session_id,
                             reason=body.reason, timestamp=now(), telegram_send=_telegram_call)
    except AbsenceExcuseError as exc:
        raise err(exc.status_code, exc.message, exc.code)


@router.post("/api/messages/{message_id}/read")
def mark_student_message_read(message_id:int, user=Depends(current_tg_user), conn=Depends(get_conn)):
    st=require_student(conn,user["id"])
    cur=conn.execute("UPDATE student_notifications SET read_at=? WHERE id=? AND student_id=?",(now(),message_id,st["id"]))
    conn.commit()
    if cur.rowcount==0: raise err(404,"پیام پیدا نشد.","not_found")
    return {"ok":True}
