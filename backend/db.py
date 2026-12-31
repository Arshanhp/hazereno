"""لایه دیتابیس SQLite (یک فایل). زمان‌ها همه epoch ثانیه (UTC) هستند."""
import os
import sqlite3

import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS students (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id    INTEGER NOT NULL UNIQUE,
    student_number TEXT    NOT NULL UNIQUE,
    first_name     TEXT    NOT NULL,
    last_name      TEXT    NOT NULL,
    username       TEXT,
    created_at     INTEGER NOT NULL,
    is_banned      INTEGER NOT NULL DEFAULT 0,
    ban_reason     TEXT,
    banned_original_number TEXT
);

CREATE TABLE IF NOT EXISTS face_profiles (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
    embedding  TEXT    NOT NULL,          -- نخستین بردار برای سازگاری ابزارهای قدیمی
    created_at INTEGER NOT NULL,
    model_name TEXT NOT NULL DEFAULT 'human-face-legacy',
    dimensions INTEGER NOT NULL DEFAULT 0,
    embeddings TEXT NOT NULL DEFAULT '[]' -- JSON شامل ۳ تا ۵ بردار هم‌مدل
);

CREATE TABLE IF NOT EXISTS teachers (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at    INTEGER NOT NULL,
    telegram_id   INTEGER UNIQUE,
    is_admin      INTEGER NOT NULL DEFAULT 0,
    is_active     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS teacher_tokens (
    token_hash TEXT PRIMARY KEY,
    teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS courses (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id  INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    course_code TEXT NOT NULL,
    name        TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    channel_chat_id TEXT,
    channel_title TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id    INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    session_code TEXT    NOT NULL,
    latitude     REAL    NOT NULL,
    longitude    REAL    NOT NULL,
    radius       REAL    NOT NULL,
    gps_required INTEGER NOT NULL DEFAULT 0,
    gps_skip_allowed INTEGER NOT NULL DEFAULT 0,
    start_time   INTEGER NOT NULL,
    end_time     INTEGER NOT NULL,
    is_active    INTEGER NOT NULL DEFAULT 1,
    class_photo_path TEXT,
    board_photo_path TEXT,
    roster_enabled INTEGER NOT NULL DEFAULT 0,
    voice_message_enabled INTEGER NOT NULL DEFAULT 0,
    summary_enabled INTEGER NOT NULL DEFAULT 0,
    voice_manual_review INTEGER NOT NULL DEFAULT 1,
    publish_audio INTEGER NOT NULL DEFAULT 0,
    report_chat_id TEXT,
    publish_mode TEXT NOT NULL DEFAULT 'each',
    retention_days INTEGER NOT NULL DEFAULT 30,
    rotating_secret TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_sessions_code ON sessions(session_code, is_active);

CREATE TABLE IF NOT EXISTS challenges (
    id         TEXT PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    fingers    INTEGER NOT NULL,
    direction  TEXT    NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    used       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS attendance (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id      INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    student_id      INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    timestamp       INTEGER NOT NULL,
    distance        REAL,
    gps_accuracy    REAL,
    face_similarity REAL,
    status          TEXT NOT NULL DEFAULT 'present',
    photo_path      TEXT,
    method          TEXT NOT NULL DEFAULT 'face',
    manual_reason   TEXT,
    UNIQUE (session_id, student_id)
);

CREATE TABLE IF NOT EXISTS course_roster (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    student_number TEXT NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    telegram_id INTEGER,
    created_at INTEGER NOT NULL,
    UNIQUE(course_id, student_number)
);
CREATE TABLE IF NOT EXISTS roster_attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    student_number TEXT NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('present','absent','late')),
    timestamp INTEGER NOT NULL,
    method TEXT NOT NULL DEFAULT 'manual',
    manual_reason TEXT NOT NULL,
    UNIQUE(session_id, student_number)
);
CREATE TABLE IF NOT EXISTS student_summaries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','needs_revision')),
    review_note TEXT,
    created_at INTEGER NOT NULL,
    reviewed_at INTEGER,
    reviewed_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
    UNIQUE(session_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_summaries_session ON student_summaries(session_id, status, created_at);

CREATE TABLE IF NOT EXISTS voice_submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    audio_path TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'message',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS student_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
    course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS course_feature_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    feature_key TEXT NOT NULL,
    settings_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
    UNIQUE(course_id, feature_key)
);

CREATE TABLE IF NOT EXISTS student_notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    read_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_student_notifications_inbox ON student_notifications(student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS absence_excuses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
    created_at INTEGER NOT NULL,
    reviewed_at INTEGER,
    reviewed_by INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
    review_note TEXT,
    UNIQUE(session_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_absence_excuses_session ON absence_excuses(session_id, status, created_at);
CREATE TABLE IF NOT EXISTS attempts (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id      INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    student_id      INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    timestamp       INTEGER NOT NULL,
    reason          TEXT NOT NULL,
    face_similarity REAL,
    distance        REAL
);
"""


def connect() -> sqlite3.Connection:
    # check_same_thread=False: FastAPI ممکن است dependency و endpoint را در threadهای مختلف اجرا کند؛
    # هر اتصال فقط توسط یک درخواست و به‌صورت ترتیبی استفاده می‌شود، پس امن است.
    conn = sqlite3.connect(config.DB_PATH, timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 10000")
    return conn


def init_db() -> None:
    os.makedirs(os.path.dirname(config.DB_PATH) or ".", exist_ok=True)
    conn = connect()
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(SCHEMA)
        # Backward-compatible migrations for older project ZIPs.
        teacher_cols = {r["name"] for r in conn.execute("PRAGMA table_info(teachers)").fetchall()}
        if "telegram_id" not in teacher_cols:
            conn.execute("ALTER TABLE teachers ADD COLUMN telegram_id INTEGER")
            conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_telegram_id ON teachers(telegram_id)")
        session_cols = {r["name"] for r in conn.execute("PRAGMA table_info(sessions)").fetchall()}
        if "class_photo_path" not in session_cols:
            conn.execute("ALTER TABLE sessions ADD COLUMN class_photo_path TEXT")
        # Additive migrations keep existing databases and attendance intact.
        migrations = {
            "students": {"is_banned": "INTEGER NOT NULL DEFAULT 0", "ban_reason": "TEXT", "banned_original_number": "TEXT"},
            "teachers": {"is_admin": "INTEGER NOT NULL DEFAULT 0", "is_active": "INTEGER NOT NULL DEFAULT 1"},
            "face_profiles": {"model_name": "TEXT NOT NULL DEFAULT 'human-face-legacy'", "dimensions": "INTEGER NOT NULL DEFAULT 0", "embeddings": "TEXT NOT NULL DEFAULT '[]'"},
            "courses": {"channel_chat_id": "TEXT", "channel_title": "TEXT"},
            "sessions": {"gps_required": "INTEGER NOT NULL DEFAULT 0", "gps_skip_allowed": "INTEGER NOT NULL DEFAULT 0", "board_photo_path": "TEXT", "roster_enabled": "INTEGER NOT NULL DEFAULT 0", "voice_message_enabled": "INTEGER NOT NULL DEFAULT 0", "summary_enabled": "INTEGER NOT NULL DEFAULT 0", "voice_manual_review": "INTEGER NOT NULL DEFAULT 1", "publish_audio": "INTEGER NOT NULL DEFAULT 0", "report_chat_id": "TEXT", "publish_mode": "TEXT NOT NULL DEFAULT 'each'", "retention_days": "INTEGER NOT NULL DEFAULT 30", "rotating_secret": "TEXT NOT NULL DEFAULT ''"},
            "attendance": {"method": "TEXT NOT NULL DEFAULT 'face'", "manual_reason": "TEXT"},
        }
        for table, cols in migrations.items():
            existing = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
            for col, declaration in cols.items():
                if col not in existing:
                    conn.execute(f"ALTER TABLE {table} ADD COLUMN {col} {declaration}")
        conn.commit()
    finally:
        conn.close()
