"""HTTP router for the admin domain. Business helpers are imported from common/service modules."""
from fastapi import APIRouter
from common import *
from common import _remove_student_media, _student_media_paths

router = APIRouter()

@router.get("/api/admin/overview")
def admin_overview(admin=Depends(current_admin), conn=Depends(get_conn)):
    return {t:conn.execute(f"SELECT COUNT(*) n FROM {t}").fetchone()["n"] for t in ("teachers","students","courses","sessions")}

@router.get("/api/admin/teachers")
def admin_list_teachers(admin=Depends(current_admin), conn=Depends(get_conn)):
    rows=conn.execute("""SELECT t.id,t.username,t.created_at,t.is_active,
      (SELECT COUNT(*) FROM courses c WHERE c.teacher_id=t.id) course_count
      FROM teachers t WHERE t.is_admin=0 ORDER BY t.id DESC""").fetchall()
    return [dict(r) for r in rows]

@router.post("/api/admin/teachers")
def admin_create_teacher(body:AdminTeacherCreateIn, admin=Depends(current_admin), conn=Depends(get_conn)):
    try:
        cur=conn.execute("INSERT INTO teachers(username,password_hash,created_at,is_admin,is_active) VALUES(?,?,?,0,1)",
            (body.username.strip(),security.hash_password(body.password),now()))
        conn.commit()
    except sqlite3.IntegrityError:
        raise err(409,"این نام کاربری قبلاً ثبت شده است.","username_taken")
    return {"ok":True,"id":cur.lastrowid}

@router.patch("/api/admin/teachers/{teacher_id}")
def admin_set_teacher_status(teacher_id:int, body:AdminTeacherStatusIn, admin=Depends(current_admin), conn=Depends(get_conn)):
    cur=conn.execute("UPDATE teachers SET is_active=? WHERE id=? AND is_admin=0",(int(body.active),teacher_id))
    if not cur.rowcount: raise err(404,"استاد پیدا نشد.","not_found")
    if not body.active: conn.execute("DELETE FROM teacher_tokens WHERE teacher_id=?",(teacher_id,))
    conn.commit(); return {"ok":True,"active":body.active}

@router.delete("/api/admin/teachers/{teacher_id}")
def admin_delete_teacher(teacher_id:int, admin=Depends(current_admin), conn=Depends(get_conn)):
    row=conn.execute("SELECT id FROM teachers WHERE id=? AND is_admin=0",(teacher_id,)).fetchone()
    if not row: raise err(404,"استاد پیدا نشد.","not_found")
    photo_paths=[r[0] for r in conn.execute("""SELECT a.photo_path FROM attendance a JOIN sessions s ON s.id=a.session_id
      JOIN courses c ON c.id=s.course_id WHERE c.teacher_id=? AND a.photo_path IS NOT NULL
      UNION SELECT s.class_photo_path FROM sessions s JOIN courses c ON c.id=s.course_id WHERE c.teacher_id=? AND s.class_photo_path IS NOT NULL
      UNION SELECT s.board_photo_path FROM sessions s JOIN courses c ON c.id=s.course_id WHERE c.teacher_id=? AND s.board_photo_path IS NOT NULL""",
      (teacher_id,teacher_id,teacher_id)).fetchall()]
    audio_paths=[r[0] for r in conn.execute("""SELECT v.audio_path FROM voice_submissions v JOIN sessions s ON s.id=v.session_id
      JOIN courses c ON c.id=s.course_id WHERE c.teacher_id=?""",(teacher_id,)).fetchall()]
    conn.execute("DELETE FROM teachers WHERE id=?",(teacher_id,));conn.commit()
    _remove_student_media(photo_paths,audio_paths)
    return {"ok":True}

@router.get("/api/admin/students")
def admin_list_students(q:Optional[str]=None, admin=Depends(current_admin), conn=Depends(get_conn)):
    if q:
        term="%"+q.strip()+"%"
        rows=conn.execute("SELECT id,student_number,COALESCE(banned_original_number,student_number) display_student_number,first_name,last_name,telegram_id,is_banned,ban_reason,created_at FROM students WHERE student_number LIKE ? OR banned_original_number LIKE ? OR first_name LIKE ? OR last_name LIKE ? ORDER BY id DESC LIMIT 500",(term,term,term,term)).fetchall()
    else:
        rows=conn.execute("SELECT id,student_number,COALESCE(banned_original_number,student_number) display_student_number,first_name,last_name,telegram_id,is_banned,ban_reason,created_at FROM students ORDER BY id DESC LIMIT 500").fetchall()
    return [dict(r) for r in rows]

@router.patch("/api/admin/students/{student_id}")
def admin_update_student(student_id:int, body:AdminStudentUpdateIn, admin=Depends(current_admin), conn=Depends(get_conn)):
    row=conn.execute("SELECT id FROM students WHERE id=?",(student_id,)).fetchone()
    if not row: raise err(404,"دانشجو پیدا نشد.","not_found")
    vals=body.model_dump(exclude_unset=True)
    if not vals: return {"ok":True}
    if "student_number" in vals:
        vals["student_number"]=norm_digits(vals["student_number"])
        if not re.fullmatch(r"\d{3,20}",vals["student_number"]): raise err(400,"شماره دانشجویی باید فقط عدد باشد.","bad_number")
    is_banned=conn.execute("SELECT is_banned FROM students WHERE id=?",(student_id,)).fetchone()["is_banned"]
    if is_banned and "student_number" in vals:
        vals["banned_original_number"]=vals.pop("student_number")
    cols=", ".join(f"{k}=?" for k in vals)
    try: conn.execute(f"UPDATE students SET {cols} WHERE id=?",[*vals.values(),student_id]);conn.commit()
    except sqlite3.IntegrityError: raise err(409,"شماره دانشجویی تکراری است.","number_taken")
    return {"ok":True}

@router.post("/api/admin/students/{student_id}/ban")
def admin_ban_student(student_id:int, body:BanIn, admin=Depends(current_admin), conn=Depends(get_conn)):
    row=conn.execute("SELECT student_number,is_banned,banned_original_number FROM students WHERE id=?",(student_id,)).fetchone()
    if not row: raise err(404,"دانشجو پیدا نشد.","not_found")
    if body.banned:
        number=row["student_number"]
        if not row["is_banned"]:
            conn.execute("UPDATE students SET is_banned=1,ban_reason=?,banned_original_number=?,student_number=? WHERE id=?",(body.reason.strip(),number,f"BANNED-{student_id}-{number}",student_id))
    else:
        original=row["banned_original_number"]
        if original and conn.execute("SELECT 1 FROM students WHERE student_number=? AND id<>?",(original,student_id)).fetchone():
            raise err(409,"شماره اصلی اکنون متعلق به دانشجوی دیگری است؛ ابتدا شماره دیگری اختصاص بده.","number_taken")
        conn.execute("UPDATE students SET is_banned=0,ban_reason=NULL,student_number=COALESCE(banned_original_number,student_number),banned_original_number=NULL WHERE id=?",(student_id,))
    conn.commit(); return {"ok":True,"banned":body.banned}

@router.delete("/api/admin/students/{student_id}")
def admin_delete_student(student_id:int, admin=Depends(current_admin), conn=Depends(get_conn)):
    row=conn.execute("SELECT id FROM students WHERE id=?",(student_id,)).fetchone()
    if not row: raise err(404,"دانشجو پیدا نشد.","not_found")
    photo_paths,audio_paths=_student_media_paths(conn,student_id)
    conn.execute("DELETE FROM students WHERE id=?",(student_id,));conn.commit()
    _remove_student_media(photo_paths,audio_paths)
    return {"ok":True}
