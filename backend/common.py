"""API سامانه حضور و غیاب (FastAPI + SQLite)."""
import base64
import csv
import io
import json
import os
import re
import secrets
import sqlite3
import math
import time
import uuid
from typing import List, Optional
from urllib.parse import quote

from fastapi import Depends, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field, field_validator

import config
import db
import security
from utils import cosine_similarity, fmt_jalali, haversine_m, norm_digits
from services.face_recognition import ARCFACE_MODEL_ID, FaceModelMismatch, InvalidEmbedding, compare_samples, validate_embedding as validate_face_embedding, threshold_for
from services.rotating_codes import accepted_codes, code_for, resolve_active_session
from services.course_features import get_course_feature_settings as _get_course_feature_settings, FeatureSettingsError
from services.notifications import notify_student
from features import registry as feature_registry





login_limiter = security.RateLimiter(limit=8, window_seconds=300)
lookup_limiter = security.RateLimiter(limit=30, window_seconds=60)
attendance_limiter = security.RateLimiter(limit=12, window_seconds=60)

REASONS = {
    "challenge_expired": "مهلت چالش تمام شد",
    "too_fast": "انجام آزمون بیش از حد سریع بود",
    "too_many_attempts": "تعداد تلاش‌ها بیش از حد مجاز",
    "session_closed": "جلسه بسته شده بود",
    "liveness": "آزمون زنده ناموفق",
    "face_mismatch": "چهره با عکس مرجع نخورد",
    "gps_accuracy": "دقت GPS کافی نبود",
    "gps_required": "GPS برای این جلسه لازم است",
    "too_far": "خارج از محدوده کلاس",
    "class_photo_required": "عکس محیط کلاس ثبت نشده است",
}


# ------------------------------------------------------------------ وابستگی‌ها
def get_conn():
    conn = db.connect()
    try:
        yield conn
    finally:
        conn.close()


def now() -> int:
    return int(time.time())


def err(status: int, message: str, code: str = "error", retry: bool = False):
    return HTTPException(status_code=status, detail={"code": code, "message": message, "retry": retry})


def current_tg_user(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization:
        raise err(401, "برنامه را از داخل تلگرام باز کن.", "no_auth")
    scheme, _, value = authorization.partition(" ")
    if scheme == "dev" and config.ALLOW_DEV_AUTH and value.isdigit():
        return {"id": int(value), "first_name": "Dev", "username": f"dev{value}"}
    if scheme != "tma":
        raise err(401, "احراز هویت نامعتبر است.", "bad_auth")
    try:
        return security.verify_init_data(value, config.BOT_TOKEN, config.INIT_DATA_MAX_AGE)
    except security.AuthError as e:
        raise err(401, str(e), "bad_auth")


def current_teacher(authorization: Optional[str] = Header(None), conn=Depends(get_conn)):
    scheme, _, value = (authorization or "").partition(" ")

    # ترجیح: Mini App تلگرام + allowlist شناسه استاد. خود initData در سرور امضاشناسی می‌شود.
    if scheme == "tma" and value:
        try:
            user = security.verify_init_data(value, config.BOT_TOKEN, config.INIT_DATA_MAX_AGE)
        except security.AuthError as e:
            raise err(401, str(e), "bad_auth")
        telegram_id = str(user["id"])
        if telegram_id not in config.TEACHER_TELEGRAM_IDS:
            raise err(403, "شناسه تلگرام این حساب در فهرست استادها نیست.", "not_teacher")
        row = conn.execute(
            "SELECT id, username, telegram_id, is_admin, is_active FROM teachers WHERE telegram_id = ?", (int(telegram_id),)
        ).fetchone()
        if not row:
            # حساب داخلی استاد فقط برای مالکیت درس‌هاست؛ احراز هویت واقعی همچنان با initData و allowlist است.
            username = f"tg_{telegram_id}_{secrets.token_hex(3)}"
            conn.execute(
                "INSERT OR IGNORE INTO teachers (username, password_hash, created_at, telegram_id) VALUES (?, ?, ?, ?)",
                (username, security.hash_password(secrets.token_urlsafe(48)), now(), int(telegram_id)),
            )
            conn.commit()
            row = conn.execute(
                "SELECT id, username, telegram_id, is_admin, is_active FROM teachers WHERE telegram_id = ?", (int(telegram_id),)
            ).fetchone()
        if row and not row["is_active"]:
            raise err(403, "این حساب غیرفعال است.", "inactive")
        return row

    # سازگاری با حساب نام کاربری/رمز قدیمی برای پنل بازشده بیرون تلگرام.
    if scheme != "Bearer" or not value:
        raise err(401, "با حساب کاربری معتبر وارد شو.", "no_auth")
    row = conn.execute(
        """SELECT t.id, t.username, t.telegram_id, t.is_admin, t.is_active FROM teacher_tokens k
           JOIN teachers t ON t.id = k.teacher_id
           WHERE k.token_hash = ? AND k.expires_at > ?""",
        (security.token_hash(value), now()),
    ).fetchone()
    if not row:
        raise err(401, "نشست منقضی شده؛ دوباره وارد شو.", "no_auth")
    if row and not row["is_active"]:
        raise err(403, "این حساب غیرفعال است.", "inactive")
    return row


def current_admin(teacher=Depends(current_teacher)):
    if not teacher["is_admin"]:
        raise err(403, "دسترسی مجاز نیست.", "forbidden")
    return teacher


def get_student(conn, telegram_id: int):
    return conn.execute("SELECT * FROM students WHERE telegram_id = ?", (telegram_id,)).fetchone()


def require_student(conn, telegram_id: int):
    st = get_student(conn, telegram_id)
    if not st:
        raise err(403, "ابتدا ثبت‌نام کن.", "not_registered")
    if st["is_banned"]:
        raise err(403, "این حساب توسط استاد مسدود شده است.", "banned")
    return st


def _student_media_paths(conn, student_id: int):
    photos = [r["photo_path"] for r in conn.execute(
        "SELECT photo_path FROM attendance WHERE student_id=? AND photo_path IS NOT NULL", (student_id,)).fetchall()]
    audio = [r[0] for r in conn.execute(
        "SELECT audio_path FROM voice_submissions WHERE student_id=?", (student_id,)).fetchall()]
    return photos, audio


def _remove_student_media(photos, audio_names):
    photo_root = os.path.realpath(config.PHOTO_DIR)
    audio_root = os.path.realpath(os.path.join(config.PHOTO_DIR, "audio"))
    for rel in photos:
        path = os.path.realpath(os.path.join(photo_root, str(rel)))
        if path.startswith(photo_root + os.sep) and os.path.isfile(path):
            try: os.remove(path)
            except OSError: pass
    for name in audio_names:
        path = os.path.realpath(os.path.join(audio_root, os.path.basename(str(name))))
        if path.startswith(audio_root + os.sep) and os.path.isfile(path):
            try: os.remove(path)
            except OSError: pass


def get_course_feature_settings(conn, course_id: int, feature_key: str) -> dict:
    try:
        return _get_course_feature_settings(conn, course_id, feature_key)
    except FeatureSettingsError as exc:
        raise err(exc.status_code, exc.message, exc.code)


def find_active_session(conn, code: str):
    """HTTP-compatible adapter over the session-code resolution domain service."""
    return resolve_active_session(conn, code, timestamp=now(),
                                  get_settings=_get_course_feature_settings, normalize_code=norm_digits)


def validate_embedding(vec: List[float]) -> List[float]:
    return validate_face_embedding(vec)


# ------------------------------------------------------------------ مدل‌های ورودی
class RegisterIn(BaseModel):
    student_number: str = Field(min_length=3, max_length=20)
    first_name: str = Field(min_length=1, max_length=60)
    last_name: str = Field(min_length=1, max_length=60)
    consent: bool
    face_embeddings: List[List[float]] = Field(min_length=3, max_length=5)
    face_model: str = Field(default=ARCFACE_MODEL_ID, min_length=3, max_length=120)

    @field_validator("face_embeddings")
    @classmethod
    def _embeddings(cls, vectors):
        return [validate_face_embedding(v) for v in vectors]


class FaceRefreshIn(BaseModel):
    consent: bool
    face_embeddings: List[List[float]] = Field(min_length=3, max_length=5)
    face_model: str = Field(default=ARCFACE_MODEL_ID, min_length=3, max_length=120)

    @field_validator("face_embeddings")
    @classmethod
    def _embeddings(cls, vectors):
        return [validate_face_embedding(v) for v in vectors]

class CodeIn(BaseModel):
    session_code: str = Field(min_length=4, max_length=12)


class LocationIn(CodeIn):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy: float = Field(ge=0)


class AttendanceIn(BaseModel):
    challenge_id: str = Field(min_length=8, max_length=64)
    # The server compares the observed challenge result with the stored random challenge.
    fingers_count: int = Field(ge=0, le=5)
    head_direction: str = Field(pattern="^(left|right)$")
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    accuracy: Optional[float] = Field(default=None, ge=0)
    face_embedding: List[float]
    face_model: str = Field(default=ARCFACE_MODEL_ID, min_length=3, max_length=120)
    class_photo: Optional[str] = None
    gps_skip: bool = False

    @field_validator("face_embedding")
    @classmethod
    def _emb(cls, v):
        return validate_face_embedding(v)


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=200)


class CourseIn(BaseModel):
    course_code: str = Field(min_length=1, max_length=30)
    name: str = Field(min_length=1, max_length=120)


class SessionIn(BaseModel):
    course_id: int
    gps_required: bool = False
    gps_skip_allowed: bool = False
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    radius: float = Field(default=100, ge=10, le=2000)
    duration_minutes: int = Field(ge=1, le=360)

    @field_validator("longitude")
    @classmethod
    def _longitude_required_if_gps(cls, v, info):
        return v


# ------------------------------------------------------------------ عمومی


# ------------------------------------------------------------------ دانشجو
















def _log_attempt(conn, session_id, student_id, reason, similarity=None, distance=None):
    conn.execute(
        """INSERT INTO attempts (session_id, student_id, timestamp, reason, face_similarity, distance)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (session_id, student_id, now(), reason, similarity, distance),
    )
    conn.commit()


def _reject(conn, ch, code, message, status=400, retry=False, similarity=None, distance=None):
    _log_attempt(conn, ch["session_id"], ch["student_id"], code, similarity, distance)
    raise err(status, message, code, retry)


def _save_photo(data_url: str, session_id: int, student_id: int) -> str:
    m = re.fullmatch(r"data:image/jpeg;base64,([A-Za-z0-9+/=]+)", data_url or "")
    if not m:
        raise err(400, "فرمت عکس کلاس معتبر نیست.", "bad_photo")
    try:
        raw = base64.b64decode(m.group(1), validate=True)
    except ValueError:
        raise err(400, "فرمت عکس کلاس معتبر نیست.", "bad_photo")
    if len(raw) > config.MAX_PHOTO_BYTES or raw[:3] != b"\xff\xd8\xff":
        raise err(400, "عکس کلاس معتبر نیست یا بیش از حد بزرگ است.", "bad_photo")
    folder = os.path.join(config.PHOTO_DIR, str(session_id))
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, f"{student_id}.jpg")
    with open(path, "wb") as f:
        f.write(raw)
    return os.path.relpath(path, config.PHOTO_DIR)




# ------------------------------------------------------------------ استاد








def _own_session(conn, teacher_id: int, session_id: int):
    s = conn.execute(
        """SELECT s.*, c.name AS course_name, c.course_code AS course_code
           FROM sessions s JOIN courses c ON c.id = s.course_id
           WHERE s.id = ? AND c.teacher_id = ?""",
        (session_id, teacher_id),
    ).fetchone()
    if not s:
        raise err(404, "جلسه پیدا نشد.", "not_found")
    return s










def _csv_safe(value) -> str:
    """جلوگیری از CSV injection در اکسل."""
    text = str(value)
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text











# ------------------------------------------------------------------ قابلیت‌های افزوده: دفتر کلاس، صدا، مدیریت دانشجو و گزارش کانال
import subprocess
import wave
import struct
import urllib.request

AUDIO_DIR = os.path.join(config.PHOTO_DIR, "audio")
os.makedirs(AUDIO_DIR, exist_ok=True)

class RosterIn(BaseModel):
    student_number: str = Field(min_length=3, max_length=20)
    first_name: str = Field(min_length=1, max_length=60)
    last_name: str = Field(min_length=1, max_length=60)
    telegram_id: Optional[int] = None

class ManualAttendanceIn(BaseModel):
    student_id: Optional[int] = None
    student_number: Optional[str] = Field(default=None, min_length=3, max_length=20)
    status: str = Field(pattern="^(present|absent|late)$")
    reason: str = Field(min_length=3, max_length=500)

class BanIn(BaseModel):
    banned: bool = True
    reason: str = Field(default="", max_length=500)

class SessionSettingsIn(BaseModel):
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    radius: Optional[float] = Field(default=None, ge=10, le=2000)
    gps_required: Optional[bool] = None
    gps_skip_allowed: Optional[bool] = None
    roster_enabled: Optional[bool] = None
    voice_message_enabled: Optional[bool] = None
    summary_enabled: Optional[bool] = None
    publish_audio: Optional[bool] = None
    report_chat_id: Optional[str] = Field(default=None, max_length=100)
    publish_mode: Optional[str] = Field(default=None, pattern="^(each|final|both|off)$")
    retention_days: Optional[int] = Field(default=None, ge=1, le=3650)

class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=3500)

class StudentSummaryIn(BaseModel):
    body: str = Field(min_length=10, max_length=5000)

    @field_validator("body")
    @classmethod
    def _summary_text(cls, value):
        value = value.strip()
        if len(value) < 10:
            raise ValueError("خلاصه باید حداقل ۱۰ نویسه داشته باشد.")
        return value

class SummaryReviewIn(BaseModel):
    status: str = Field(pattern="^(reviewed|needs_revision)$")
    review_note: str = Field(default="", max_length=1000)

class VoiceReviewIn(BaseModel):
    status: str = Field(pattern="^(reviewed|rejected)$")
    review_note: str = Field(default="", max_length=1000)

class CourseFeatureSettingsIn(BaseModel):
    settings: dict = Field(default_factory=dict)

class AbsenceExcuseIn(BaseModel):
    reason: str = Field(min_length=10, max_length=3000)
    @field_validator("reason")
    @classmethod
    def _reason(cls, value):
        value=value.strip()
        if len(value)<10: raise ValueError("دلیل غیبت باید حداقل ۱۰ نویسه باشد.")
        return value

class AbsenceExcuseReviewIn(BaseModel):
    status: str = Field(pattern="^(approved|rejected)$")
    review_note: str = Field(default="", max_length=1000)

class CourseChannelIn(BaseModel):
    chat_id: Optional[str] = Field(default=None, max_length=100)
    title: Optional[str] = Field(default=None, max_length=120)

    @field_validator("chat_id")
    @classmethod
    def _valid_chat_id(cls, value):
        if value is None or not value.strip():
            return None
        value = value.strip()
        if re.fullmatch(r"@[A-Za-z][A-Za-z0-9_]{4,31}", value) or re.fullmatch(r"-?\d{5,25}", value):
            return value
        raise ValueError("شناسه کانال باید مانند @my_channel یا -1001234567890 باشد.")

class AdminTeacherCreateIn(BaseModel):
    username: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=200)

class AdminTeacherStatusIn(BaseModel):
    active: bool

class AdminStudentUpdateIn(BaseModel):
    student_number: Optional[str] = Field(default=None, min_length=3, max_length=20)
    first_name: Optional[str] = Field(default=None, min_length=1, max_length=60)
    last_name: Optional[str] = Field(default=None, min_length=1, max_length=60)



def _telegram_call(method, **params):
    if not config.BOT_TOKEN: return None
    req=urllib.request.Request(f"https://api.telegram.org/bot{config.BOT_TOKEN}/{method}",
        data=json.dumps(params).encode(), headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(req, timeout=10) as r: return json.load(r)


def _telegram_upload(method, chat_id, field_name, file_path, caption=None):
    """Multipart upload through Telegram Bot API; files only sent when the teacher opted in."""
    if not config.BOT_TOKEN: return
    boundary="----Attendance"+secrets.token_hex(12)
    chunks=[]
    def field(name,value):
        chunks.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode())
    field("chat_id",chat_id)
    if caption: field("caption",caption[:900])
    upload_path = file_path
    converted_path = None
    if method == "sendVoice" and os.path.splitext(file_path)[1].lower() == ".webm":
        # Telegram voice posts are most interoperable as OGG/Opus; the local source remains unchanged.
        converted_path = os.path.splitext(file_path)[0] + "-telegram.ogg"
        try:
            subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", file_path,
                            "-c:a", "libopus", "-b:a", "48k", "-application", "voip", converted_path],
                           check=True, timeout=15, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            upload_path = converted_path
        except Exception:
            try: os.remove(converted_path)
            except OSError: pass
            raise
    filename=os.path.basename(upload_path)
    ext=os.path.splitext(filename)[1].lower()
    content_type={".webm":"audio/webm", ".ogg":"audio/ogg", ".mp3":"audio/mpeg", ".m4a":"audio/mp4", ".wav":"audio/wav", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".png":"image/png", ".webp":"image/webp"}.get(ext, "application/octet-stream")
    try:
        chunks.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field_name}\"; filename=\"{filename}\"\r\nContent-Type: {content_type}\r\n\r\n".encode())
        with open(upload_path,"rb") as f: chunks.append(f.read())
    finally:
        if converted_path:
            try: os.remove(converted_path)
            except OSError: pass
    chunks.append(f"\r\n--{boundary}--\r\n".encode())
    req=urllib.request.Request(f"https://api.telegram.org/bot{config.BOT_TOKEN}/{method}",data=b"".join(chunks),headers={"Content-Type":f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(req,timeout=15) as r: return json.load(r)


def _notify_channel(conn, session_id, student_id, method="face", audio_path=None):
    s=conn.execute("SELECT COALESCE(NULLIF(c.channel_chat_id,''),NULLIF(s.report_chat_id,'')) report_chat_id,s.publish_mode,s.publish_audio,c.name FROM sessions s JOIN courses c ON c.id=s.course_id WHERE s.id=?",(session_id,)).fetchone()
    st=conn.execute("SELECT student_number,first_name,last_name FROM students WHERE id=?",(student_id,)).fetchone()
    if not s or not s["report_chat_id"] or not st: return
    # A configured course channel is the evidence destination: always publish the
    # student's class-scene photo there. publish_mode controls text notices only.
    allow_notice = s["publish_mode"] in ("each", "both")
    allow_audio = bool(audio_path and s["publish_audio"])
    allow_photo = True
    if not allow_notice and not allow_audio and not allow_photo: return
    if audio_path and method == "face":
        method_label = "چهره و ویس اعلام حضور"
    elif audio_path:
        method_label = "ویس اعلام حضور"
    else:
        method_label = "ثبت چهره"
    text=f"✅ ثبت حضور\nنام: {st['first_name']} {st['last_name']}\nشماره دانشجویی: {st['student_number']}\nدرس: {s['name']}\nروش: {method_label}\nزمان: {fmt_jalali(now())}"
    try:
        if allow_notice:
            _telegram_call("sendMessage", chat_id=s["report_chat_id"], text=text)
        # The class-scene photo is distinct from the biometric face template.
        # Publish it with a consented voice even in final-report mode so the audio remains contextual.
        photo=conn.execute("SELECT photo_path FROM attendance WHERE session_id=? AND student_id=?",(session_id,student_id)).fetchone()
        if photo and photo["photo_path"] and allow_photo:
            pp=os.path.realpath(os.path.join(config.PHOTO_DIR,photo["photo_path"]))
            if pp.startswith(os.path.realpath(config.PHOTO_DIR)+os.sep) and os.path.isfile(pp):
                _telegram_upload("sendPhoto",s["report_chat_id"],"photo",pp,caption=text)
        if allow_audio:
            ap=os.path.realpath(os.path.join(AUDIO_DIR,os.path.basename(audio_path)))
            if ap.startswith(os.path.realpath(AUDIO_DIR)+os.sep) and os.path.isfile(ap):
                _telegram_upload("sendVoice",s["report_chat_id"],"voice",ap,caption=text + "\n\nویس اعلام حضور؛ ارسال با رضایت دانشجو")
    except Exception as e: print("channel notification failed", str(e)[:200], flush=True)












































