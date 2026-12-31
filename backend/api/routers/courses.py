"""HTTP router for the courses domain. Business helpers are imported from common/service modules."""
from fastapi import APIRouter
from services.course_features import update_course_feature_settings, FeatureSettingsError
from common import *

router = APIRouter()

@router.get("/api/teacher/courses/{course_id}/roster")
def roster(course_id: int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    c=conn.execute("SELECT id FROM courses WHERE id=? AND teacher_id=?",(course_id,teacher["id"])).fetchone()
    if not c: raise err(404,"درس پیدا نشد.","not_found")
    rows=conn.execute("SELECT * FROM course_roster WHERE course_id=? ORDER BY student_number",(course_id,)).fetchall()
    return [dict(r) for r in rows]

@router.post("/api/teacher/courses/{course_id}/roster")
def add_roster(course_id: int, body: RosterIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    c=conn.execute("SELECT id FROM courses WHERE id=? AND teacher_id=?",(course_id,teacher["id"])).fetchone()
    if not c: raise err(404,"درس پیدا نشد.","not_found")
    number=norm_digits(body.student_number)
    try:
        cur=conn.execute("INSERT INTO course_roster(course_id,student_number,first_name,last_name,telegram_id,created_at) VALUES(?,?,?,?,?,?)",
            (course_id,number,body.first_name.strip(),body.last_name.strip(),body.telegram_id,now())); conn.commit()
    except sqlite3.IntegrityError: raise err(409,"این شماره دانشجویی در دفتر این درس وجود دارد.","duplicate")
    return {"ok":True,"id":cur.lastrowid}


@router.get("/api/teacher/courses/{course_id}/feature-settings")
def list_course_feature_settings(course_id:int, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    course=conn.execute("SELECT id FROM courses WHERE id=? AND teacher_id=?",(course_id,teacher["id"])).fetchone()
    if not course: raise err(404,"درس پیدا نشد.","not_found")
    items=[]
    for definition in feature_registry.list_features():
        items.append({"key":definition.key,"title":definition.title,"settings":get_course_feature_settings(conn,course_id,definition.key),"defaults":definition.defaults})
    return items


@router.patch("/api/teacher/courses/{course_id}/feature-settings/{feature_key}")
def update_feature_settings(course_id:int, feature_key:str, body:CourseFeatureSettingsIn, teacher=Depends(current_teacher), conn=Depends(get_conn)):
    course=conn.execute("SELECT id FROM courses WHERE id=? AND teacher_id=?",(course_id,teacher["id"])).fetchone()
    if not course: raise err(404,"درس پیدا نشد.","not_found")
    try:
        normalized=update_course_feature_settings(conn,course_id=course_id,feature_key=feature_key,
            patch=body.settings,timestamp=now(),updated_by=teacher["id"])
    except FeatureSettingsError as exc:
        raise err(exc.status_code,exc.message,exc.code)
    return {"ok":True,"key":feature_key,"settings":normalized}
