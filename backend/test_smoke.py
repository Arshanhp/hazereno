"""Integration tests for model-aware registration, rotating codes, absence excuses and reports.

Run: cd backend && python -m pytest -q
"""
import base64
import hashlib
import hmac
import json
import os
import random
import tempfile
import time
from io import BytesIO
from urllib.parse import urlencode

_tmp = tempfile.mkdtemp(prefix="attendance-tests-")
os.environ.update(
    BOT_TOKEN="123456:TEST-TOKEN",
    DB_PATH=os.path.join(_tmp, "attendance.db"),
    PHOTO_DIR=os.path.join(_tmp, "photos"),
    CHALLENGE_MIN_SECONDS="0",
    REQUIRE_CLASS_PHOTO="1",
)

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

import config  # noqa: E402
import db  # noqa: E402
import main  # noqa: E402
import security  # noqa: E402
from utils import fmt_jalali  # noqa: E402
from services.face_recognition import compare_samples, FaceModelMismatch  # noqa: E402
from services.rotating_codes import accepted_codes, code_for  # noqa: E402

BOT = os.environ["BOT_TOKEN"]
MODEL = "arcface-mobilefacenet-w600k-v1"
JPEG = "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff" + b"0" * 500).decode()


def init_data(user_id, auth_date=None, token=BOT):
    fields = {
        "auth_date": str(auth_date or int(time.time())),
        "query_id": "AAH",
        "user": json.dumps({"id": user_id, "first_name": "T", "username": f"u{user_id}"}),
    }
    check = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


def tma(user_id, **kw):
    return {"Authorization": "tma " + init_data(user_id, **kw)}


def vec(seed, n=512):
    rnd = random.Random(seed)
    return [rnd.uniform(-1, 1) for _ in range(n)]


def test_service_invariants():
    same = code_for("private-session-secret", 120, 30)
    assert same == code_for("private-session-secret", 121, 30)
    assert same in accepted_codes("private-session-secret", 121, 30)
    assert code_for("different-session-secret", 120, 30) != same
    assert len(accepted_codes("private-session-secret", 121, 30)) in (1, 2)
    score, threshold = compare_samples(MODEL, 512, [vec(1)], MODEL, vec(1))
    assert score > 0.999 and threshold == 0.40
    try:
        compare_samples(MODEL, 512, [vec(1)], "another-model", vec(1))
    except FaceModelMismatch:
        pass
    else:
        raise AssertionError("embeddings from different models must never be compared")
    ts = int(time.mktime((2026, 10, 18, 12, 0, 0, 0, 0, 0)))
    assert fmt_jalali(ts).startswith("1405/07/26")


def test_integrated_attendance_and_excuse_flow(monkeypatch):
    # Use a fresh test DB and prevent real Telegram network calls.
    config.DB_PATH = os.path.join(_tmp, "integrated.db")
    config.PHOTO_DIR = os.path.join(_tmp, "integrated-photos")
    config.REQUIRE_CLASS_PHOTO = True
    config.FACE_MODEL_ID = MODEL
    db.init_db()
    import api.routers.sessions as sessions_router
    import api.routers.student as student_router
    sessions_router._telegram_call = lambda *a, **kw: {"ok": True}
    student_router._telegram_call = lambda *a, **kw: {"ok": True}

    with TestClient(main.app) as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/me").status_code == 401
        assert client.get("/api/me", headers=tma(1, token="999:WRONG")).status_code == 401
        assert client.get("/api/me", headers=tma(1, auth_date=int(time.time()) - 10 * 86400)).status_code == 401
        assert client.get("/api/me", headers=tma(1)).json()["registered"] is False

        # Register 3–5 on-device ArcFace samples; only normalized vectors reach the API.
        refs = [vec(1), vec(2), vec(3)]
        reg = {"student_number": "۴۰۱۲۳۴۵۶", "first_name": "علی", "last_name": "رضایی",
               "consent": True, "face_embeddings": refs, "face_model": MODEL}
        assert client.post("/api/register", json={**reg, "consent": False}, headers=tma(1)).status_code == 400
        response = client.post("/api/register", json=reg, headers=tma(1))
        assert response.status_code == 200, response.text
        face_ref = client.get("/api/face-reference", headers=tma(1)).json()
        assert not face_ref["requires_reregistration"]
        assert face_ref["face_model"] == MODEL and face_ref["dimensions"] == 512
        assert len(face_ref["face_embeddings"]) == 3
        assert "photo" not in face_ref and "image" not in face_ref
        assert client.post("/api/register", json=reg, headers=tma(1)).status_code == 409

        # Create a teacher and course in the same way as the admin CLI.
        conn = db.connect()
        conn.execute("INSERT INTO teachers(username,password_hash,created_at) VALUES(?,?,?)",
                     ("prof", security.hash_password("correct-horse"), int(time.time())))
        conn.commit(); conn.close()
        login = client.post("/api/teacher/login", json={"username": "prof", "password": "correct-horse"})
        assert login.status_code == 200
        teacher_headers = {"Authorization": "Bearer " + login.json()["token"]}
        cid_resp = client.post("/api/teacher/courses", json={"course_code": "CS-101", "name": "هوش مصنوعی"}, headers=teacher_headers)
        assert cid_resp.status_code == 200, cid_resp.text
        course_id = cid_resp.json()["id"]
        session_resp = client.post("/api/teacher/sessions", headers=teacher_headers, json={
            "course_id": course_id, "duration_minutes": 30, "gps_required": False,
            "gps_skip_allowed": False, "radius": 100,
        })
        assert session_resp.status_code == 200, session_resp.text
        session_id, static_code = session_resp.json()["id"], session_resp.json()["session_code"]

        # The rotating feature is registered through the generic course-feature registry and is off by default.
        feature_resp = client.get(f"/api/teacher/courses/{course_id}/feature-settings", headers=teacher_headers)
        assert feature_resp.status_code == 200
        rotating = next(x for x in feature_resp.json() if x["key"] == "rotating_code")
        assert rotating["settings"] == {"enabled": False, "interval_seconds": 45}
        assert client.get(f"/api/session/{static_code}", headers=tma(1)).status_code == 200  # access code resolves independently; class list is private

        conn = db.connect()
        conn.execute("INSERT INTO course_roster(course_id,student_number,first_name,last_name,telegram_id,created_at) VALUES(?,?,?,?,?,?)",
                     (course_id, "40123456", "علی", "رضایی", 1, int(time.time())))
        conn.commit(); conn.close()
        # A second enrolled student intentionally does not check in; session close must create an absence and prompt.
        reg2 = {"student_number":"40123457", "first_name":"مینا", "last_name":"کریمی",
                "consent":True, "face_embeddings":[vec(21),vec(22),vec(23)], "face_model":MODEL}
        assert client.post("/api/register", json=reg2, headers=tma(2)).status_code == 200
        with db.connect() as conn:
            conn.execute("INSERT INTO course_roster(course_id,student_number,first_name,last_name,telegram_id,created_at) VALUES(?,?,?,?,?,?)",
                         (course_id, "40123457", "مینا", "کریمی", 2, int(time.time())))
            conn.commit()
        mine = client.get("/api/my-classes", headers=tma(1))
        assert mine.status_code == 200
        assert any(x["session_id"] == session_id and x["status"] == "not_marked" for x in mine.json())

        # GPS is optional by default, then course/session settings can explicitly enable it and GPS-skip independently.
        defaults = client.get(f"/api/teacher/sessions/{session_id}/settings", headers=teacher_headers).json()
        assert not defaults["gps_required"] and not defaults["gps_skip_allowed"]
        settings_resp = client.patch(f"/api/teacher/sessions/{session_id}/settings", headers=teacher_headers,
                    json={"gps_required": True, "gps_skip_allowed": True, "latitude": 35.7052, "longitude": 51.4028})
        assert settings_resp.status_code == 200, settings_resp.text
        loaded = client.get(f"/api/teacher/sessions/{session_id}/settings", headers=teacher_headers).json()
        assert loaded["gps_required"] and loaded["gps_skip_allowed"]
        # Turn GPS back off for the integration attendance (distance not required in this test).
        client.patch(f"/api/teacher/sessions/{session_id}/settings", headers=teacher_headers,
                     json={"gps_required": False, "gps_skip_allowed": False})

        # End-to-end attendance: random server-side hand target + model-tagged vector + rear-camera classroom photo.
        info = client.get(f"/api/session/{static_code}", headers=tma(1))
        assert info.status_code == 200 and not info.json()["already_attended"]
        challenge_resp = client.post("/api/challenge", json={"session_code": static_code}, headers=tma(1))
        assert challenge_resp.status_code == 200, challenge_resp.text
        challenge = challenge_resp.json()
        assert 1 <= challenge["fingers"] <= 5 and challenge["direction"] in ("left", "right")
        wrong_hand = client.post("/api/attendance", headers=tma(1), json={
            "challenge_id": challenge["challenge_id"], "fingers_count": (challenge["fingers"] + 1) % 6,
            "head_direction": challenge["direction"], "face_embedding": refs[0], "face_model": MODEL, "class_photo": JPEG,
        })
        assert wrong_hand.status_code == 400 and wrong_hand.json()["detail"]["code"] == "liveness"
        attend = client.post("/api/attendance", headers=tma(1), json={
            "challenge_id": challenge["challenge_id"], "fingers_count": challenge["fingers"],
            "head_direction": challenge["direction"], "face_embedding": refs[0], "face_model": MODEL, "class_photo": JPEG,
        })
        assert attend.status_code == 200, attend.text
        assert attend.json()["similarity"] > 0.99
        assert client.post("/api/voice/samples", headers=tma(1)).status_code == 404

        # Enable rotating code for the course; current and previous codes are accepted by lookup.
        updated = client.patch(f"/api/teacher/courses/{course_id}/feature-settings/rotating_code",
            headers=teacher_headers, json={"settings": {"enabled": True, "interval_seconds": 30}})
        assert updated.status_code == 200, updated.text
        display = client.get(f"/api/teacher/sessions/{session_id}/display-code", headers=teacher_headers)
        assert display.status_code == 200 and display.json()["rotation_enabled"]
        current_code, previous_code = display.json()["current_code"], display.json()["previous_code"]
        for code in {current_code, previous_code}:
            check = client.get(f"/api/session/{code}", headers=tma(1))
            assert check.status_code == 200, check.text
        # Once rotation is enabled, the old fixed static code must not bypass it.
        if static_code not in {current_code, previous_code}:
            assert client.get(f"/api/session/{static_code}", headers=tma(1)).status_code == 404

        # Mark absent manually, submit one excuse request, reject duplicates, approve, then verify reports.
        absent = client.post(f"/api/teacher/sessions/{session_id}/manual-attendance", headers=teacher_headers,
                             json={"student_number": "40123456", "status": "absent", "reason": "ثبت غیبت برای آزمون"})
        assert absent.status_code == 200, absent.text
        notices = client.get("/api/messages", headers=tma(1)).json()
        assert any(m["kind"] == "absence_excuse_prompt" for m in notices)
        excuse = client.post(f"/api/absences/{session_id}/excuse", headers=tma(1), json={"reason": "به علت بیماری امکان حضور در کلاس را نداشتم."})
        assert excuse.status_code == 200, excuse.text
        assert excuse.json()["status"] == "pending"
        assert client.post(f"/api/absences/{session_id}/excuse", headers=tma(1), json={"reason": "درخواست تکراری برای همان جلسه"}).status_code == 409
        pending = client.get(f"/api/teacher/sessions/{session_id}/absence-excuses", headers=teacher_headers)
        assert pending.status_code == 200 and pending.json()[0]["status"] == "pending"
        reviewed = client.post(f"/api/teacher/absence-excuses/{excuse.json()['id']}/review", headers=teacher_headers,
                               json={"status": "approved", "review_note": "مدرک بررسی شد"})
        assert reviewed.status_code == 200 and reviewed.json()["attendance_status"] == "excused_absence"
        with db.connect() as conn:
            status = conn.execute("SELECT status FROM attendance WHERE session_id=? AND student_id=(SELECT id FROM students WHERE telegram_id=1)", (session_id,)).fetchone()["status"]
            request_count = conn.execute("SELECT COUNT(*) n FROM absence_excuses WHERE session_id=? AND student_id=(SELECT id FROM students WHERE telegram_id=1)", (session_id,)).fetchone()["n"]
        assert status == "excused_absence" and request_count == 1
        workbook_resp = client.get(f"/api/teacher/sessions/{session_id}/export.xlsx", headers=teacher_headers)
        assert workbook_resp.status_code == 200
        workbook = load_workbook(BytesIO(workbook_resp.content), read_only=True)
        assert "آمار وضعیت" in workbook.sheetnames
        summary = list(workbook["آمار وضعیت"].values)
        assert ("غیبت موجه", 1) in summary
        report = client.get(f"/api/teacher/sessions/{session_id}/roster-report", headers=teacher_headers).json()
        assert report["excused_absence"] == 1

        # Changing the configured face model forces re-enrollment while preserving course/attendance history.
        new_model = "test-mobileface-v2"
        key = "FACE_DIMENSIONS_TEST_MOBILEFACE_V2"
        monkeypatch.setenv(key, "512")
        monkeypatch.setattr(config, "FACE_MODEL_ID", new_model)
        check_profile = client.get("/api/face-reference", headers=tma(1)).json()
        assert check_profile["requires_reregistration"] and check_profile["reason"] == "model_changed"
        refresh = client.post("/api/face-reference", headers=tma(1), json={
            "consent": True, "face_model": new_model, "face_embeddings": [vec(11), vec(12), vec(13)]
        })
        assert refresh.status_code == 200, refresh.text
        assert refresh.json()["model_name"] == new_model and refresh.json()["samples"] == 3
        assert client.get("/api/face-reference", headers=tma(1)).json()["face_model"] == new_model

        # Ending the session persists implicit roster absences and issues an app/TG excuse prompt.
        closed = client.post(f"/api/teacher/sessions/{session_id}/end", headers=teacher_headers)
        assert closed.status_code == 200, closed.text
        assert closed.json()["registered_absences"] == 1
        student2_messages = client.get("/api/messages", headers=tma(2)).json()
        assert any(item["kind"] == "absence_excuse_prompt" and item["session_id"] == session_id for item in student2_messages)
        with db.connect() as conn:
            student2_status = conn.execute(
                "SELECT a.status FROM attendance a JOIN students st ON st.id=a.student_id WHERE a.session_id=? AND st.telegram_id=2",
                (session_id,),
            ).fetchone()["status"]
        assert student2_status == "absent"
        second_excuse = client.post(f"/api/absences/{session_id}/excuse", headers=tma(2),
                                    json={"reason":"به دلیل مشکل اضطراری خانوادگی در کلاس حاضر نشدم."})
        assert second_excuse.status_code == 200, second_excuse.text
        second_review = client.post(f"/api/teacher/absence-excuses/{second_excuse.json()['id']}/review",
                                    headers=teacher_headers, json={"status":"rejected", "review_note":"دلیل تأیید نشد"})
        assert second_review.status_code == 200 and second_review.json()["attendance_status"] == "absent"
