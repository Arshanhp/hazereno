# سامانهٔ حضور و غیاب Telegram Mini App

نسخهٔ بازآرایی‌شده با FastAPI، SQLite و فرانت‌اند سبک فارسی. نقطهٔ ورود ASGI (`backend/main.py`) فقط اپ را می‌سازد و روترهای دامنه را وصل می‌کند. مستندات کامل مسیرها، ورودی‌ها و خروجی‌ها در [`docs/API.md`](docs/API.md) است.

## ساختار پروژه

```text
attendance-miniapp/
├── backend/
│   ├── main.py                 # فقط ساخت FastAPI و اتصال routerها
│   ├── api/routers/             # HTTP endpoints: student, teacher, courses, sessions, messaging, reports, admin
│   ├── services/                # قوانین دامنهٔ مشترک و مستقل از UI/HTTP
│   │   ├── attendance.py        # کنترل نتیجه چالش و درج رکورد حضور
│   │   ├── session_lifecycle.py # بستن جلسه و ثبت غیبت‌های باقیمانده از روی دفتر درس
│   │   ├── absence_excuses.py   # ثبت/بررسی غیبت موجه
│   │   ├── face_recognition.py  # اعتبارسنجی، هم‌مدل بودن و cosine similarity بردارها
│   │   ├── rotating_codes.py   # کد چرخشی HMAC با راز جلسه
│   │   └── notifications.py    # اعلان داخل برنامه و ارسال تلاش‌شده به تلگرام
│   ├── features/                # رجیستری قابل توسعهٔ تنظیمات هر درس
│   ├── db.py, config.py, security.py
│   └── test_smoke.py
├── frontend/
│   ├── face-engine.js           # Human.js → Quality → Alignment → ArcFace ONNX → Embedding
│   ├── app.js, index.html       # رابط دانشجو و چالش دست
│   ├── teacher.js, teacher.html # رابط سبک استاد/مدیر
│   ├── human/, mediapipe/, onnxruntime/  # هنگام استقرار به صورت local نصب می‌شوند
│   └── models/face/             # وزن مدل مجاز باید در این مسیر قرار گیرد
├── docs/API.md
└── deploy/
```

روترها در لایهٔ HTTP اعتبارسنجی ورودی و پاسخ‌ها را مدیریت می‌کنند. قواعد قابل استفادهٔ مجدد مانند تطبیق چهره، کد چرخشی، اعتبارسنجی چالش، بستن جلسه، ثبت غیبت‌های نهایی و چرخهٔ درخواست غیبت موجه در `services` قرار دارند. تنظیمات قابلیت‌های هر درس در `features/<capability>/feature.py` تعریف می‌شوند؛ برای افزودن یک تنظیم قابلیت جدید، یک پکیج با `feature.py`، `key`, `defaults`, `validator` و عنوان تعریف کنید. رجیستری به‌صورت خودکار آن را کشف می‌کند و API عمومی `feature-settings` آن را در تنظیمات هر درس در دسترس می‌گذارد.

## قابلیت‌ها

- ثبت‌نام دانشجو با ۳ تا ۵ نمونهٔ چهرهٔ باکیفیت؛ فقط بردار ویژگی به API ارسال می‌شود، عکس مرجع خام در مرورگر پردازش می‌شود.
- خط لولهٔ چهره: تشخیص Human.js، بررسی تک‌چهره بودن/اندازه/تاری/نور/زاویه، هم‌ترازی پنج نقطه به ۱۱۲×۱۱۲، تولید بردار ArcFace با `onnxruntime-web` و مقایسهٔ cosine. همهٔ کتابخانه‌ها و وزن‌ها از همان سرور وب ارائه می‌شوند.
- مدل و ابعاد کنار بردارها ذخیره می‌شود؛ بردارهای مدل متفاوت با هم مقایسه نمی‌شوند. تغییر `FACE_MODEL_ID` مسیر ثبت مجدد چهره را فعال می‌کند.
- چالش سروری دست ۱ تا ۵ انگشت و جهت چرخش سر؛ MediaPipe Hands روی دستگاه اجرا می‌شود، نتایج چند فریم پایدار می‌شوند، و سرور با مقدار چالش/مهلت/تلاش‌ها تطبیق را انجام می‌دهد.
- GPS هنگام ایجاد جلسه خاموش؛ استاد می‌تواند GPS اجباری و اجازه رد GPS هنگام اختلال را جداگانه تنظیم کند.
- کد چرخشی جلسه، اختیاری و پیش‌فرض خاموش؛ بازه ۳۰ تا ۶۰ ثانیه، راز جدا برای هر جلسه، و پذیرش کد جاری/قبلی.
- ثبت دستی حاضر/غایب/تأخیر با شماره دانشجویی و دلیل؛ `کلاس‌های من`؛ دفتر کلاس؛ اعلان غیبت و درخواست متنی غیبت موجه؛ نتیجهٔ تأیید یا رد داخل برنامه و تلگرام.
- کانال مجزا برای هر درس، عکس دوربین پشت برای شواهد، عکس تخته، خلاصهٔ متنی/ویس توضیحی و گزارش CSV/XLSX. شیت `آمار وضعیت` غیبت موجه را جدا می‌شمارد.
- هیچ نمونه‌برداری هویتی صدا یا امتیاز شباهت گوینده وجود ندارد. ویس توضیحی اختیاری و با رضایت صریح ارسال می‌شود و فقط برای بازبینی استاد است.
- پنل مدیریت استادان و دانشجویان. مدیر از همان فرم ورود استاد استفاده می‌کند و دسترسی مدیریتی فقط سمت سرور بررسی می‌شود.

## نیازمندی مدل چهره و مجوز

فایل مدل `w600k_mbf.onnx` داخل ZIP گنجانده نشده است؛ به‌جای توزیع خودکار وزن‌هایی که شرایط مجوزشان مناسب پروژه نیست، باید وزن دارای مجوز استفادهٔ موردنظر را خودت فراهم کنی و در مسیر زیر قرار بدهی:

```text
frontend/models/face/w600k_mbf.onnx
```

`face-engine.js` در مسیر `/models/face/w600k_mbf.onnx` آن را از همان origin بارگذاری می‌کند. در صورتی که مدل دیگری انتخاب شود، باید شناسه و پیش‌پردازش/ابعاد آن را فقط در ماژول `frontend/face-engine.js` هماهنگ کنی و مقدار `FACE_MODEL_ID`/آستانهٔ مختص همان مدل را در `/etc/attendance.env` تنظیم کنی. شناسهٔ جدید به‌طور خودکار مسیر ثبت مجدد را فعال می‌کند.

وزن‌های pretrained منتشرشدهٔ InsightFace ممکن است فقط برای پژوهش غیرتجاری مجاز باشند. پیش از استفادهٔ تجاری یا سازمانی، مجوز دقیق وزن را بررسی کن یا مدل دارای مجوز مناسب انتخاب کن. آستانهٔ cosine پیش‌فرض `0.40` است؛ این مقدار «احتمال هویت» نیست و باید با عکس‌های واقعی، false accept و false reject کالیبره شود.

## اجرای محلی

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt httpx pytest
export BOT_TOKEN='توکن ربات آزمایشی'
export DB_PATH=/tmp/attendance.db PHOTO_DIR=/tmp/attendance-photos
export FRONTEND_DIR=../frontend ALLOW_DEV_AUTH=1
python -m pytest -q
uvicorn main:app --host 127.0.0.1 --port 8000
```

`ALLOW_DEV_AUTH=1` فقط برای توسعهٔ لوکال است؛ روی سرور اینترنتی باید `0` باشد. برای آزمایش کامل مرورگر، ابزارهای جاوااسکریپت را نصب کن:

```bash
bash ../deploy/fetch_human.sh ../frontend/human
bash ../deploy/fetch_client_models.sh
```

این اسکریپت‌ها Human.js و مدل‌های آن، ONNX Runtime Web و MediaPipe Hands را در پوشه‌های فرانت‌اند می‌گذارند. وزن مدل چهره را جداگانه با مجوز مناسب قرار بده. مرورگر/Telegram Mini App به HTTPS برای دسترسی دوربین نیاز دارد.

## استقرار روی Ubuntu

```bash
sudo DOMAIN=attendance.example.com EMAIL=admin@example.com bash deploy/install.sh
```

نصب‌کننده Nginx، HTTPS، محیط Python، سرویس API و bot و پشتیبان‌گیری زمان‌بندی‌شده را تنظیم می‌کند. برای مدل چهره، وزن مجاز را در `/var/www/attendance/frontend/models/face/w600k_mbf.onnx` قرار بده. فایل تنظیمات محرمانه در `/etc/attendance.env` است؛ آن را منتشر نکن. برای ساخت حساب‌ها از `attendance-manage create-teacher USERNAME` و `attendance-manage create-admin USERNAME` استفاده کن.

## تست و محدودیت‌ها

```bash
cd backend && python -m pytest -q
node --check ../frontend/app.js
node --check ../frontend/teacher.js
node --check ../frontend/face-engine.js
bash -n ../deploy/install.sh ../deploy/fetch_client_models.sh ../deploy/fetch_human.sh
```

تست خودکار جایگزین تست واقعی Android/iOS، مجوزهای دوربین و GPS داخل Telegram WebView و ارسال عکس/پیام به کانال نیست. چالش سمت مرورگر بازدارندهٔ ساده است و تضمین ضدتقلب قطعی نیست؛ برای تصمیم پرریسک، ارزیابی امنیتی مستقل لازم است. بردار چهره داده زیست‌سنجی است؛ رضایت روشن، محدودیت دسترسی، مدت نگهداری مناسب و رعایت مقررات محل استفاده ضروری است.


## توسعهٔ فرانت‌اند حاضرینو (React + TypeScript)

سورس React/TypeScript در `web/` و فایل‌های استاتیک قابل سرو در `frontend/` قرار دارند. برای توسعه، Node.js و npm را نصب کن، API را روی پورت ۸۰۰۰ بالا بیاور و از پوشه `web` اجرا کن:

```bash
cd web
npm install
npm run dev
npm run typecheck
npm run build
```

`npm run build` خروجی استاتیک `frontend/hazereno.js` و `frontend/hazereno.css` را می‌سازد؛ Nginx در استقرار فعلی همان پوشه `frontend/` را سرو می‌کند. APIها و مدل احراز هویت در `docs/API.md` مستند شده‌اند.
