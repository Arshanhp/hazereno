#!/usr/bin/env python3
"""ربات تلگرام (بدون وابستگی خارجی، long polling).

کارهایش:
  - دکمه منوی ربات را روی Mini App تنظیم می‌کند (جایگزین /setmenubutton در BotFather)
  - به /start با یک دکمه «ثبت حضور» و به /teacher با دکمه «پنل استاد» جواب می‌دهد

متغیرهای محیطی: BOT_TOKEN و APP_URL (مثلاً https://attendance.example.com)
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

TOKEN = os.environ.get("BOT_TOKEN", "")
APP_URL = os.environ.get("APP_URL", "").rstrip("/")
if not TOKEN or not APP_URL.startswith("https://"):
    sys.exit("BOT_TOKEN و APP_URL (با https://) باید تنظیم شوند.")

API = f"https://api.telegram.org/bot{TOKEN}/"


def call(method: str, **params):
    req = urllib.request.Request(
        API + method,
        data=json.dumps(params).encode(),
        headers={"Content-Type": "application/json"},
    )
    # مهلت اتصال باید از مهلت long polling تلگرام (۵۰ ثانیه) بیشتر باشد
    with urllib.request.urlopen(req, timeout=70) as resp:
        return json.load(resp)


def web_app_button(text: str, url: str):
    return {"inline_keyboard": [[{"text": text, "web_app": {"url": url}}]]}


def main():
    # Long polling and webhooks cannot run simultaneously; clear any stale webhook first.
    try:
        call("deleteWebhook", drop_pending_updates=False)
    except Exception as e:  # noqa: BLE001
        print("حذف webhook قبلی ناموفق بود:", e, flush=True)
    try:
        call(
            "setChatMenuButton",
            menu_button={"type": "web_app", "text": "ثبت حضور", "web_app": {"url": APP_URL + "/"}},
        )
        print("دکمه منو تنظیم شد.", flush=True)
    except Exception as e:  # noqa: BLE001
        print("تنظیم دکمه منو ناموفق بود:", e, flush=True)

    offset = 0
    while True:
        try:
            data = call("getUpdates", timeout=50, offset=offset, allowed_updates=["message"])
        except urllib.error.HTTPError as e:
            print("HTTP", e.code, flush=True)
            time.sleep(5)
            continue
        except Exception as e:  # noqa: BLE001
            print("خطا:", e, flush=True)
            time.sleep(5)
            continue

        for upd in data.get("result", []):
            offset = upd["update_id"] + 1
            msg = upd.get("message") or {}
            text = (msg.get("text") or "").strip()
            chat_id = (msg.get("chat") or {}).get("id")
            if not chat_id or msg.get("chat", {}).get("type") != "private":
                continue
            try:
                if text.startswith("/id"):
                    sender = (msg.get("from") or {}).get("id", "نامشخص")
                    call("sendMessage", chat_id=chat_id,
                         text=f"شناسه عددی تلگرام شما: {sender}\nبرای دسترسی استاد، این عدد را به TEACHER_TELEGRAM_IDS در /etc/attendance.env اضافه کن.")
                elif text.startswith("/teacher"):
                    call("sendMessage", chat_id=chat_id, text="پنل استاد:",
                         reply_markup=web_app_button("باز کردن پنل استاد", APP_URL + "/teacher.html"))
                else:
                    call("sendMessage", chat_id=chat_id,
                         text="سلام! برای ثبت حضور دکمه زیر را بزن. برای نمایش شناسه عددی تلگرام از /id استفاده کن.",
                         reply_markup=web_app_button("ثبت حضور", APP_URL + "/"))
            except Exception as e:  # noqa: BLE001
                print("ارسال پیام ناموفق:", e, flush=True)


if __name__ == "__main__":
    main()
