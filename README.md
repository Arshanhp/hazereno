# حاضرینو | Hazereno

[![CI](https://github.com/Arshanhp/hazereno/actions/workflows/ci.yml/badge.svg)](https://github.com/Arshanhp/hazereno/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

سامانه فارسی حضور و غیاب دانشگاهی با Telegram Mini App، رابط واکنش‌گرا و تشخیص چهره روی دستگاه.

## امکانات

- ثبت‌نام دانشجو با رضایت و ۳ تا ۵ نمونه بردار چهره
- ثبت حضور با تطبیق چهره، چالش تصادفی انگشت و جهت سر
- GPS اختیاری، محدوده مجاز و کد چرخشی جلسه
- مدیریت درس، دفتر دانشجویان، ثبت دستی و تأخیر
- غیبت موجه با درخواست دانشجو و بررسی استاد
- اعلان تلگرام، پیام درس، عکس تخته و ویس توضیحی اختیاری
- گزارش CSV و Excel با تفکیک غیبت موجه
- پنل مدیر برای مدیریت حساب‌ها

## مدل‌های چهره

چهار پروفایل تشخیص هویت با ONNX Runtime Web پشتیبانی می‌شوند. در هر استقرار یک مدل فعال است و دانشجویان باید بردار مرجع همان مدل را داشته باشند. وزن‌ها همراه مخزن توزیع نمی‌شوند.

| مدل | شناسه `FACE_MODEL_ID` | فایل مورد انتظار | ابعاد |
|---|---|---|---|
| Buffalo S/SC · MobileFaceNet | `arcface-mobilefacenet-w600k-v1` | `w600k_mbf.onnx` | 512 |
| SFace 2021dec INT8 | `sface-2021dec-int8-v1` | `sface_2021dec_int8.onnx` | 128 |
| EdgeFace XS gamma 0.6 | `edgeface-xs-gamma06-v1` | `edgeface_xs_gamma_06.onnx` | 512 |
| EdgeFace XXS | `edgeface-xxs-v1` | `edgeface_xxs.onnx` | 512 |

تشخیص و نقاط چهره با Human.js انجام می‌شود. استخراج بردار روی مرورگر با مدل انتخاب‌شده انجام می‌شود. چهار مدل در یک درخواست با هم ترکیب نمی‌شوند.

فایل `w600k_mbf.onnx` بخش شناسایی چهره در بسته‌های Buffalo S و Buffalo SC از InsightFace است. حاضرینو از همین بخش استفاده می‌کند و تشخیص چهره را به Human.js می‌سپارد. سایر اجزای بسته Buffalo مانند SCRFD همراه پروژه نیستند. شناسه قبلی مدل برای حفظ سازگاری پروفایل‌های ثبت‌شده حفظ شده است.

### نصب وزن مدل

فایل مجاز مدل را در `frontend/models/face/` قرار دهید و `FACE_MODEL_ID` را در محیط سرویس تنظیم کنید. برای بررسی قرارداد ورودی و خروجی، در یک محیط مجازی `numpy` و `onnxruntime` را نصب کنید و اجرا کنید.

```bash
python scripts/check_face_model.py sface-2021dec-int8-v1 frontend/models/face/sface_2021dec_int8.onnx
```

منابع مدل‌ها

- [InsightFace](https://github.com/deepinsight/insightface) برای MobileFaceNet. وزن‌های ازپیش‌آموزش‌دیده ممکن است محدودیت پژوهشی داشته باشند. مجوز دقیق وزن را بررسی کنید.
- [OpenCV Zoo SFace INT8](https://github.com/opencv/opencv_zoo/blob/main/models/face_recognition_sface/face_recognition_sface_2021dec_int8.onnx) با مجوز اعلام‌شده Apache-2.0. نام فایل دانلودشده را به `sface_2021dec_int8.onnx` تغییر دهید. شرایط استفاده و داده آموزشی را برای کاربرد خود بررسی کنید.
- [EdgeFace](https://github.com/otroshi/edgeface) برای XS و XXS با مجوز BSD-3-Clause مخزن کد. مجوز checkpoint و داده آموزشی را جداگانه بررسی کنید.

برای تبدیل checkpoint مجاز EdgeFace به ONNX، از نسخه محلی مخزن رسمی EdgeFace و وابستگی‌های آن به همراه `torch`، `onnx`، `onnxruntime` و `numpy` استفاده کنید.

```bash
python scripts/export_edgeface.py --source /path/to/edgeface --checkpoint /path/to/edgeface_xxs.pt --variant edgeface_xxs --output frontend/models/face/edgeface_xxs.onnx
```

اسکریپت خروجی ONNX را با خروجی PyTorch مقایسه می‌کند. برای XS مقدار variant را `edgeface_xs_gamma_06` و نام خروجی را مطابق جدول قرار دهید.

در محیط عملیاتی می‌توانید `FACE_MODEL_SHA256` را با SHA-256 فایل فعال تنظیم کنید. سرور هنگام شروع و مرورگر هنگام بارگذاری، هش را بررسی می‌کنند. با تغییر شناسه مدل، ثبت مجدد چهره خودکار درخواست می‌شود. هنگام تعویض وزن با همان شناسه، پیش از بهره‌برداری ثبت مجدد همه نمونه‌ها را برنامه‌ریزی کنید. آستانه cosine باید با داده واقعی کالیبره شود. مقدار پیش‌فرض هر مدل صرفاً نقطه شروع است.

## اجرای محلی

پیش‌نیازها Python 3.10+، Node.js 22+ و محیط Bash برای نصب کتابخانه‌های مرورگر هستند.

```bash
python -m venv .venv
# Linux / macOS
source .venv/bin/activate
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt pytest httpx
bash deploy/fetch_human.sh frontend/human
bash deploy/fetch_client_models.sh
```

وزن مدل انتخابی را طبق جدول نصب کنید. اسکریپت‌های بالا کتابخانه‌های مرورگر را نصب می‌کنند. سپس از ریشه پروژه در Linux اجرا کنید.

```bash
export BOT_TOKEN='YOUR_TELEGRAM_BOT_TOKEN'
export DB_PATH="$PWD/work-data/attendance.db" PHOTO_DIR="$PWD/work-data/photos"
export FRONTEND_DIR="$PWD/frontend"
mkdir -p work-data
cd backend
uvicorn main:app --host 127.0.0.1 --port 8000
```

برای توسعه فرانت‌اند در ترمینال دیگر

```bash
cd web
npm ci
npm run dev
```

رابط توسعه روی پورت 5173 است. ورود واقعی دانشجو به داده امضاشده تلگرام نیاز دارد. دوربین در مرورگر به HTTPS یا localhost نیاز دارد. احراز هویت توسعه فقط برای محیط محلی با `ALLOW_DEV_AUTH=1` فعال می‌شود.

## استقرار و آزمون

راهنمای استقرار Ubuntu در `deploy/install.sh` و نمونه تنظیمات در `deploy/attendance.env.example` است. پیش از اجرای نصب‌کننده، دامنه، HTTPS، توکن ربات و مسیرهای داده را بررسی کنید. تنظیمات تولید در `/etc/attendance.env` قرار می‌گیرند. پس از نصب، مدل مجاز را در مسیر frontend روی سرور قرار دهید و سرویس را با تنظیمات مدل فعال راه‌اندازی کنید.

```bash
cd backend && python -m pytest -q
# از ریشه پروژه
node --test tests/*.test.cjs
cd web && npm ci && npm run typecheck && npm run build
npm run test:mobile
```

آزمون `test:mobile` ناوبری و عرض صفحه را در شش اندازه نمایشگر و چهار نقش با داده آزمایشی بررسی می‌کند. در صورت نیاز مسیر Chrome یا Chromium را در متغیر `CHROME_PATH` قرار دهید. آزمون دوربین و Telegram WebView روی گوشی واقعی همچنان لازم است.

دستور `npm run test:camera` پیش‌نمایش، ثبت عکس کلاس و آزادسازی دوربین را با دوربین آزمایشی Chromium بررسی می‌کند. این آزمون جای تست Safari روی iPhone یا Telegram روی Android را نمی‌گیرد. دسترسی دوربین در هر دو پلتفرم به HTTPS و مجوز سیستم و WebView وابسته است.

مسیرهای API در [docs/API.md](docs/API.md) مستند شده‌اند. `/api/health` زنده بودن سرویس و `/api/ready` وجود فایل مدل فعال را بررسی می‌کند.

## حریم خصوصی و محدودیت‌ها

بردار چهره داده زیست‌سنجی است. رضایت، کنترل دسترسی، سیاست حذف و الزامات قانونی محل استفاده را پیش از بهره‌برداری بررسی کنید. چالش‌های سمت مرورگر و GPS ارسالی قابل جعل هستند. سامانه برای تصمیم‌های حساس به ارزیابی امنیتی مستقل و امکان بررسی دستی نیاز دارد. تست‌های خودکار جای آزمون دوربین و تلگرام روی دستگاه واقعی را نمی‌گیرند.

## مجوز

کد پروژه تحت [MIT](LICENSE) منتشر شده است. کتابخانه‌ها و وزن‌های مدل تابع مجوزهای خود هستند و مشمول تغییر مجوز این پروژه نمی‌شوند.
