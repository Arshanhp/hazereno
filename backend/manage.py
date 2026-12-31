#!/usr/bin/env python3
"""ابزار مدیریت از خط فرمان.

نمونه‌ها (روی سرور، داخل پوشه backend):
  sudo -u attendance env $(cat /etc/attendance.env | xargs) .venv/bin/python manage.py create-teacher dr_alaeiyan
  ... manage.py list-students
  ... manage.py reset-student 40123456       # حذف ثبت‌نام (مثلاً عکس مرجع بد)
  ... manage.py purge-photos --days 30       # پاک‌سازی عکس‌های قدیمی
  ... manage.py purge-media                  # پاک‌سازی خودکار نمونه‌ها و ویس‌های منقضی
  ... manage.py backup /var/backups/attendance.db
  ... manage.py stats
"""
import argparse
import getpass
import os
import shutil
import sqlite3
import sys
import time

import config
import db
import security
from utils import norm_digits


def cmd_create_teacher(args):
    password = getpass.getpass("رمز عبور (حداقل ۸ نویسه): ")
    if len(password) < 8:
        sys.exit("رمز خیلی کوتاه است.")
    if password != getpass.getpass("تکرار رمز: "):
        sys.exit("دو رمز یکسان نیستند.")
    conn = db.connect()
    try:
        row = conn.execute("SELECT id FROM teachers WHERE username = ?", (args.username,)).fetchone()
        if row:
            conn.execute(
                "UPDATE teachers SET password_hash = ? WHERE id = ?", (security.hash_password(password), row["id"])
            )
            conn.execute("DELETE FROM teacher_tokens WHERE teacher_id = ?", (row["id"],))
            print("رمز استاد به‌روزرسانی شد.")
        else:
            conn.execute(
                "INSERT INTO teachers (username, password_hash, created_at) VALUES (?, ?, ?)",
                (args.username, security.hash_password(password), int(time.time())),
            )
            print("استاد ساخته شد.")
        conn.commit()
    finally:
        conn.close()


def cmd_create_admin(args):
    """Create or promote a local account that authenticates through the normal teacher login form."""
    password = getpass.getpass("رمز عبور حساب مدیریتی (حداقل ۸ نویسه): ")
    if len(password) < 8:
        sys.exit("رمز خیلی کوتاه است.")
    if password != getpass.getpass("تکرار رمز: "):
        sys.exit("دو رمز یکسان نیستند.")
    conn = db.connect()
    try:
        row = conn.execute("SELECT id FROM teachers WHERE username=?", (args.username,)).fetchone()
        if row:
            conn.execute("UPDATE teachers SET password_hash=?,is_admin=1,is_active=1 WHERE id=?",
                          (security.hash_password(password), row["id"]))
            conn.execute("DELETE FROM teacher_tokens WHERE teacher_id=?", (row["id"],))
            print("حساب موجود به دسترسی مدیریت ارتقا یافت و رمز به‌روزرسانی شد.")
        else:
            conn.execute("INSERT INTO teachers(username,password_hash,created_at,is_admin,is_active) VALUES(?,?,?,1,1)",
                          (args.username, security.hash_password(password), int(time.time())))
            print("حساب مدیریتی ساخته شد؛ ورود آن از همان فرم ورود استاد انجام می‌شود.")
        conn.commit()
    finally:
        conn.close()


def cmd_link_teacher(args):
    """Attach a Telegram user ID to an existing teacher account, preserving course ownership."""
    telegram_id = str(args.telegram_id).strip()
    if not telegram_id.isdigit() or int(telegram_id) <= 0:
        sys.exit("شناسه تلگرام باید عدد مثبت باشد.")
    conn = db.connect()
    try:
        row = conn.execute("SELECT id FROM teachers WHERE username = ?", (args.username,)).fetchone()
        if not row:
            sys.exit("استاد با این نام کاربری پیدا نشد.")
        taken = conn.execute("SELECT username FROM teachers WHERE telegram_id = ? AND id <> ?", (int(telegram_id), row["id"])).fetchone()
        if taken:
            sys.exit(f"این شناسه قبلاً به حساب {taken['username']} متصل است.")
        conn.execute("UPDATE teachers SET telegram_id = ? WHERE id = ?", (int(telegram_id), row["id"]))
        conn.commit()
        print(f"شناسه تلگرام به حساب {args.username} متصل شد؛ درس‌ها و جلسه‌های قبلی حفظ می‌شوند.")
    finally:
        conn.close()


def cmd_list_students(_args):
    conn = db.connect()
    rows = conn.execute(
        "SELECT student_number, first_name, last_name, username, telegram_id FROM students ORDER BY student_number"
    ).fetchall()
    for r in rows:
        print(f'{r["student_number"]}\t{r["first_name"]} {r["last_name"]}\t@{r["username"] or "-"}\t{r["telegram_id"]}')
    print(f"جمع: {len(rows)}")


def cmd_reset_student(args):
    number = norm_digits(args.student_number)
    conn = db.connect()
    cur = conn.execute("DELETE FROM students WHERE student_number = ?", (number,))
    conn.commit()
    print("حذف شد (ثبت‌نام، بردار چهره، حضورها و تلاش‌ها)." if cur.rowcount else "دانشجو پیدا نشد.")


def cmd_purge_photos(args):
    cutoff = time.time() - args.days * 86400
    removed = 0
    freed = 0
    audio_root = os.path.realpath(os.path.join(config.PHOTO_DIR, "audio"))
    for root, dirs, files in os.walk(config.PHOTO_DIR):
        # Audio has a separate per-session retention policy; purge-media owns it.
        dirs[:] = [d for d in dirs if os.path.realpath(os.path.join(root, d)) != audio_root]
        for name in files:
            path = os.path.join(root, name)
            if os.path.getmtime(path) < cutoff:
                freed += os.path.getsize(path)
                os.remove(path)
                removed += 1
    conn = db.connect()
    conn.execute("UPDATE attendance SET photo_path = NULL WHERE timestamp < ?", (int(cutoff),))
    # Remove stale references to teacher-uploaded class photos as well.
    for column in ("class_photo_path", "board_photo_path"):
        for row in conn.execute(f"SELECT id, {column} AS media_path FROM sessions WHERE {column} IS NOT NULL").fetchall():
            path = os.path.realpath(os.path.join(config.PHOTO_DIR, row["media_path"]))
            base = os.path.realpath(config.PHOTO_DIR) + os.sep
            if not path.startswith(base) or not os.path.isfile(path) or os.path.getmtime(path) < cutoff:
                conn.execute(f"UPDATE sessions SET {column} = NULL WHERE id = ?", (row["id"],))
    conn.commit()
    print(f"{removed} عکس پاک شد؛ {freed / 1e6:.1f} مگابایت آزاد شد.")


def cmd_purge_media(_args):
    """Delete expired audio files and their rows; paths are restricted to PHOTO_DIR/audio."""
    audio_root = os.path.realpath(os.path.join(config.PHOTO_DIR, "audio"))
    os.makedirs(audio_root, exist_ok=True)
    now_ts = int(time.time())
    default_submission_days = max(1, int(os.getenv("VOICE_RETENTION_DAYS", "90")))
    removed_files = 0
    removed_rows = 0

    def remove_audio(rel_name):
        nonlocal removed_files
        # Database stores basenames only; refuse paths escaping the audio directory.
        path = os.path.realpath(os.path.join(audio_root, os.path.basename(str(rel_name))))
        if not path.startswith(audio_root + os.sep):
            return
        try:
            if os.path.isfile(path):
                os.remove(path)
                removed_files += 1
        except OSError:
            pass

    conn = db.connect()
    try:
        # A per-session retention_days value wins; otherwise use the server fallback.
        submissions = conn.execute("""SELECT v.id,v.audio_path,v.created_at,
            COALESCE(NULLIF(s.retention_days,0),?) retention_days
            FROM voice_submissions v JOIN sessions s ON s.id=v.session_id""",
            (default_submission_days,)).fetchall()
        for row in submissions:
            if row["created_at"] < now_ts - int(row["retention_days"]) * 86400:
                remove_audio(row["audio_path"])
                conn.execute("DELETE FROM voice_submissions WHERE id=?", (row["id"],))
                removed_rows += 1
        conn.commit()
    finally:
        conn.close()
    print(f"{removed_rows} رکورد صوتی منقضی و {removed_files} فایل صوتی پاک شد.")


def cmd_backup(args):
    src = db.connect()
    dst = sqlite3.connect(args.path)
    with dst:
        src.backup(dst)
    dst.close()
    src.close()
    print("پشتیبان ساخته شد:", args.path)


def cmd_stats(_args):
    conn = db.connect()
    for table in ("students", "teachers", "courses", "sessions", "attendance", "attempts"):
        n = conn.execute(f"SELECT COUNT(*) AS n FROM {table}").fetchone()["n"]
        print(f"{table}: {n}")
    size = os.path.getsize(config.DB_PATH) / 1e6
    photos = sum(
        os.path.getsize(os.path.join(r, f)) for r, _d, fs in os.walk(config.PHOTO_DIR) for f in fs
    ) / 1e6
    print(f"حجم دیتابیس: {size:.2f} MB | حجم عکس‌های کلاس: {photos:.1f} MB")
    total, used, free = shutil.disk_usage(os.path.dirname(config.DB_PATH))
    print(f"دیسک آزاد: {free / 1e9:.1f} GB")


def main():
    db.init_db()
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("create-teacher"); s.add_argument("username"); s.set_defaults(fn=cmd_create_teacher)
    s = sub.add_parser("create-admin"); s.add_argument("username"); s.set_defaults(fn=cmd_create_admin)
    s = sub.add_parser("list-students"); s.set_defaults(fn=cmd_list_students)
    s = sub.add_parser("link-teacher"); s.add_argument("username"); s.add_argument("telegram_id"); s.set_defaults(fn=cmd_link_teacher)
    s = sub.add_parser("reset-student"); s.add_argument("student_number"); s.set_defaults(fn=cmd_reset_student)
    s = sub.add_parser("purge-photos"); s.add_argument("--days", type=int, default=30); s.set_defaults(fn=cmd_purge_photos)
    s = sub.add_parser("purge-media"); s.set_defaults(fn=cmd_purge_media)
    s = sub.add_parser("backup"); s.add_argument("path"); s.set_defaults(fn=cmd_backup)
    s = sub.add_parser("stats"); s.set_defaults(fn=cmd_stats)
    args = p.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
