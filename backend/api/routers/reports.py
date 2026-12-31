"""HTTP router for the reports domain. Business helpers are imported from common/service modules."""
from fastapi import APIRouter
from common import *
from common import _csv_safe, _own_session

router = APIRouter()

@router.get("/api/teacher/sessions/{session_id}/export.csv")
def export_csv(session_id: int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    s = _own_session(conn, teacher["id"], session_id)
    rows = conn.execute(
        """SELECT COALESCE(st.banned_original_number,st.student_number) AS student_number, st.first_name, st.last_name, a.timestamp, a.distance,
                  a.face_similarity, a.gps_accuracy, a.status, a.method, a.manual_reason
           FROM attendance a JOIN students st ON st.id = a.student_id
           WHERE a.session_id = ? ORDER BY st.student_number""",
        (session_id,),
    ).fetchall()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["شماره دانشجویی", "نام", "نام خانوادگی", "زمان ثبت", "وضعیت", "روش", "دلیل ثبت دستی", "فاصله (متر)", "شباهت چهره", "دقت GPS (متر)"])
    for r in rows:
        w.writerow([
            _csv_safe(r["student_number"]), _csv_safe(r["first_name"]), _csv_safe(r["last_name"]),
            fmt_jalali(r["timestamp"]), r["status"], r["method"], _csv_safe(r["manual_reason"] or ""),
            round(r["distance"] or 0), round(r["face_similarity"] or 0, 3), round(r["gps_accuracy"] or 0),
        ])
    for r in conn.execute("SELECT student_number,first_name,last_name,timestamp,status,method,manual_reason FROM roster_attendance WHERE session_id=? ORDER BY student_number",(session_id,)):
        w.writerow([_csv_safe(r["student_number"]),_csv_safe(r["first_name"]),_csv_safe(r["last_name"]),fmt_jalali(r["timestamp"]),r["status"],r["method"],_csv_safe(r["manual_reason"]),0,0,0])
    missing=conn.execute("""SELECT r.student_number,r.first_name,r.last_name FROM course_roster r
      LEFT JOIN students st ON st.student_number=r.student_number
      LEFT JOIN attendance a ON a.session_id=? AND a.student_id=st.id
      LEFT JOIN roster_attendance ra ON ra.session_id=? AND ra.student_number=r.student_number
      WHERE r.course_id=? AND a.id IS NULL AND ra.id IS NULL ORDER BY r.student_number""",(session_id,session_id,s["course_id"])).fetchall()
    for r in missing: w.writerow([_csv_safe(r["student_number"]),_csv_safe(r["first_name"]),_csv_safe(r["last_name"]),"—","absent","roster","حضور ثبت نشده",0,0,0])
    data = "﻿" + buf.getvalue()  # BOM تا اکسل فارسی را درست نشان دهد
    filename = f"attendance_{s['course_code']}_{s['session_code']}.csv".replace("/", "_").replace(" ", "_")
    return Response(
        content=data.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="session_{session_id}.csv"; '
                                        f"filename*=UTF-8''{quote(filename)}"},
    )

@router.post("/api/teacher/sessions/{session_id}/class-photo")
async def upload_teacher_class_photo(
    session_id: int,
    file: UploadFile = File(...),
    teacher=Depends(current_teacher),
    conn=Depends(get_conn),
):
    """استاد می‌تواند یک عکس مرجع از فضای کلاس برای بازبینی اضافه کند."""
    _own_session(conn, teacher["id"], session_id)
    if file.content_type not in {"image/jpeg", "image/jpg", "image/png", "image/webp"}:
        raise err(415, "فقط فایل تصویری JPEG، PNG یا WebP پذیرفته می‌شود.", "bad_photo")
    raw = await file.read(config.MAX_TEACHER_PHOTO_BYTES + 1)
    if not raw or len(raw) > config.MAX_TEACHER_PHOTO_BYTES:
        raise err(413, "عکس بیش از حد بزرگ است؛ حداکثر ۵ مگابایت مجاز است.", "photo_too_large")
    # Only JPEG is accepted for the stored extension to keep serving and validation simple.
    if file.content_type in {"image/jpeg", "image/jpg"} and not raw.startswith(b"\xff\xd8\xff"):
        raise err(400, "فایل JPEG معتبر نیست.", "bad_photo")
    if file.content_type == "image/png" and not raw.startswith(b"\x89PNG\r\n\x1a\n"):
        raise err(400, "فایل PNG معتبر نیست.", "bad_photo")
    if file.content_type == "image/webp" and not (raw.startswith(b"RIFF") and raw[8:12] == b"WEBP"):
        raise err(400, "فایل WebP معتبر نیست.", "bad_photo")

    ext = {"image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp"}[file.content_type]
    folder = os.path.join(config.PHOTO_DIR, "teacher-class")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, f"session-{session_id}.{ext}")
    with open(path, "wb") as f:
        f.write(raw)
    conn.execute("UPDATE sessions SET class_photo_path = ? WHERE id = ?", (os.path.relpath(path, config.PHOTO_DIR), session_id))
    conn.commit()
    return {"ok": True, "message": "عکس مرجع کلاس ذخیره شد."}

@router.get("/api/teacher/sessions/{session_id}/class-photo")
def get_teacher_class_photo(session_id: int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    s = _own_session(conn, teacher["id"], session_id)
    rel = s["class_photo_path"]
    if not rel:
        raise err(404, "برای این جلسه عکس مرجع کلاس ذخیره نشده است.", "not_found")
    full = os.path.realpath(os.path.join(config.PHOTO_DIR, rel))
    base = os.path.realpath(config.PHOTO_DIR) + os.sep
    if not full.startswith(base) or not os.path.isfile(full):
        raise err(404, "فایل عکس کلاس پیدا نشد.", "not_found")
    return FileResponse(full, headers={"Cache-Control": "private, no-store"})

@router.get("/api/teacher/sessions/{session_id}/photo/{student_id}")
def class_photo(session_id: int, student_id: int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    _own_session(conn, teacher["id"], session_id)
    row = conn.execute(
        "SELECT photo_path FROM attendance WHERE session_id = ? AND student_id = ?", (session_id, student_id)
    ).fetchone()
    if not row or not row["photo_path"]:
        raise err(404, "عکسی ثبت نشده است.", "not_found")
    path = os.path.realpath(os.path.join(config.PHOTO_DIR, row["photo_path"]))
    if not path.startswith(os.path.realpath(config.PHOTO_DIR) + os.sep) or not os.path.isfile(path):
        raise err(404, "فایل عکس پیدا نشد (ممکن است پاک‌سازی شده باشد).", "not_found")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=300"})

@router.post("/api/teacher/sessions/{session_id}/board-photo")
async def upload_board_photo(session_id:int,file:UploadFile=File(...),teacher=Depends(current_teacher),conn=Depends(get_conn)):
    _own_session(conn,teacher["id"],session_id)
    if file.content_type not in {"image/jpeg","image/png","image/webp"}: raise err(415,"فقط JPEG/PNG/WebP پذیرفته می‌شود.","bad_photo")
    raw=await file.read(config.MAX_TEACHER_PHOTO_BYTES+1)
    if not raw or len(raw)>config.MAX_TEACHER_PHOTO_BYTES: raise err(413,"حداکثر حجم عکس ۵ مگابایت است.","photo_too_large")
    ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[file.content_type]
    folder=os.path.join(config.PHOTO_DIR,"boards"); os.makedirs(folder,exist_ok=True); path=os.path.join(folder,f"session-{session_id}.{ext}")
    with open(path,"wb") as f:f.write(raw)
    conn.execute("UPDATE sessions SET board_photo_path=? WHERE id=?",(os.path.relpath(path,config.PHOTO_DIR),session_id));conn.commit()
    return {"ok":True}

@router.get("/api/teacher/sessions/{session_id}/board-photo")
def get_board_photo(session_id:int,teacher=Depends(current_teacher),conn=Depends(get_conn)):
    s=_own_session(conn,teacher["id"],session_id); rel=s["board_photo_path"]
    if not rel: raise err(404,"عکس تخته ثبت نشده است.","not_found")
    path=os.path.realpath(os.path.join(config.PHOTO_DIR,rel)); base=os.path.realpath(config.PHOTO_DIR)+os.sep
    if not path.startswith(base) or not os.path.isfile(path): raise err(404,"فایل پیدا نشد.","not_found")
    return FileResponse(path,headers={"Cache-Control":"private, no-store"})

@router.get("/api/teacher/sessions/{session_id}/export.xlsx")
def export_xlsx(session_id:int,teacher=Depends(current_teacher),conn=Depends(get_conn)):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment
    from openpyxl.utils import get_column_letter
    s=_own_session(conn,teacher["id"],session_id)
    rows=conn.execute("SELECT COALESCE(st.banned_original_number,st.student_number) student_number,st.first_name,st.last_name,a.timestamp,a.status,a.method,a.distance,a.face_similarity,a.gps_accuracy,a.manual_reason FROM attendance a JOIN students st ON st.id=a.student_id WHERE a.session_id=? ORDER BY st.student_number",(session_id,)).fetchall()
    wb=Workbook(); ws=wb.active; ws.title="حضور و غیاب"; ws.sheet_view.rightToLeft=True
    ws.append(["شماره دانشجویی","نام","نام خانوادگی","زمان","وضعیت","روش","فاصله متر","شباهت چهره","دقت GPS متر","دلیل اصلاح دستی"])
    for c in ws[1]: c.font=Font(bold=True,color="FFFFFF"); c.fill=PatternFill("solid",fgColor="263449"); c.alignment=Alignment(horizontal="center")
    for r in rows: ws.append([r["student_number"],r["first_name"],r["last_name"],fmt_jalali(r["timestamp"]),r["status"],r["method"],r["distance"],r["face_similarity"],r["gps_accuracy"],r["manual_reason"]])
    for r in conn.execute("SELECT student_number,first_name,last_name,timestamp,status,method,manual_reason FROM roster_attendance WHERE session_id=? ORDER BY student_number",(session_id,)):
        ws.append([r["student_number"],r["first_name"],r["last_name"],fmt_jalali(r["timestamp"]),r["status"],r["method"],None,None,None,r["manual_reason"]])
    if True:
        missing=conn.execute("""SELECT r.student_number,r.first_name,r.last_name FROM course_roster r
          LEFT JOIN students st ON st.student_number=r.student_number
          LEFT JOIN attendance a ON a.session_id=? AND a.student_id=st.id
          LEFT JOIN roster_attendance ra ON ra.session_id=? AND ra.student_number=r.student_number
          WHERE r.course_id=? AND a.id IS NULL AND ra.id IS NULL ORDER BY r.student_number""",(session_id,session_id,s["course_id"])).fetchall()
        for r in missing: ws.append([r["student_number"],r["first_name"],r["last_name"],"—","absent","roster",None,None,None,"حضور ثبت نشده"])
    # Explicit status summary in a separate sheet so excused absences are never merged into ordinary absences.
    summary=wb.create_sheet("آمار وضعیت")
    summary.sheet_view.rightToLeft=True
    counts=conn.execute("SELECT status,COUNT(*) n FROM attendance WHERE session_id=? GROUP BY status",(session_id,)).fetchall()
    count_map={r["status"]:r["n"] for r in counts}
    roster_counts=conn.execute("SELECT status,COUNT(*) n FROM roster_attendance WHERE session_id=? GROUP BY status",(session_id,)).fetchall()
    for r in roster_counts: count_map[r["status"]]=count_map.get(r["status"],0)+r["n"]
    # Roster members without a row are already shown as absent in the detail sheet/report.
    # Count those inferred absences here too, without double-counting manual roster records.
    count_map["absent"] = count_map.get("absent", 0) + len(missing)
    summary.append(["وضعیت", "تعداد"])
    for c in summary[1]: c.font=Font(bold=True,color="FFFFFF"); c.fill=PatternFill("solid",fgColor="263449")
    for status,label in [("present","حاضر"),("late","تأخیر"),("absent","غایب"),("excused_absence","غیبت موجه")]:
        summary.append([label,count_map.get(status,0)])
    summary.append(["کل ثبت‌ها",sum(count_map.values())])
    summary.column_dimensions["A"].width=24; summary.column_dimensions["B"].width=16
    summary.freeze_panes="A2"
    for col in ws.columns:
        letter=get_column_letter(col[0].column); ws.column_dimensions[letter].width=min(32,max(14,max(len(str(c.value or "")) for c in col)+2))
    ws.freeze_panes="A2"; ws.auto_filter.ref=ws.dimensions
    out=io.BytesIO(); wb.save(out)
    return Response(content=out.getvalue(),media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",headers={"Content-Disposition":f'attachment; filename="attendance_{session_id}.xlsx"'})

@router.get("/api/teacher/sessions/{session_id}/roster-report")
def roster_report(session_id:int,teacher=Depends(current_teacher),conn=Depends(get_conn)):
    s=_own_session(conn,teacher["id"],session_id)
    rows=conn.execute("""SELECT r.student_number,r.first_name,r.last_name,r.telegram_id,
      COALESCE(a.status,ra.status,'absent') status,COALESCE(a.timestamp,ra.timestamp) timestamp,
      COALESCE(a.method,ra.method,'roster') method,COALESCE(a.manual_reason,ra.manual_reason) manual_reason
      FROM course_roster r LEFT JOIN students st ON st.student_number=r.student_number
      LEFT JOIN attendance a ON a.session_id=? AND a.student_id=st.id
      LEFT JOIN roster_attendance ra ON ra.session_id=? AND ra.student_number=r.student_number
      WHERE r.course_id=? ORDER BY r.student_number""",(session_id,session_id,s["course_id"])).fetchall()
    result=[]
    for r in rows:
        status=r["status"] or "absent"
        result.append({"student_number":r["student_number"],"name":r["first_name"]+" "+r["last_name"],"status":status,"time":fmt_jalali(r["timestamp"]) if r["timestamp"] else None,"method":r["method"],"manual_reason":r["manual_reason"]})
    return {"enabled":True,"total":len(result),"present":sum(1 for r in result if r["status"]=="present"),"late":sum(1 for r in result if r["status"]=="late"),"absent":sum(1 for r in result if r["status"]=="absent"),"excused_absence":sum(1 for r in result if r["status"]=="excused_absence"),"rows":result}
