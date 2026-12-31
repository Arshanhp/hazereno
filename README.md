<div align="center">

<img src="docs/assets/hazereno-banner.svg" alt="Hazereno — Smart attendance for education" width="100%">

# حاضرینو | Hazereno

**سامانه هوشمند حضور و غیاب دانشگاهی با Telegram Mini App**

از ثبت چهره و حضور دانشجو تا مدیریت جلسه و گزارش آموزشی، در یک محیط فارسی و واکنش‌گرا.

[![CI](https://github.com/Arshanhp/hazereno/actions/workflows/ci.yml/badge.svg)](https://github.com/Arshanhp/hazereno/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-18-149ECA?logo=react&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-API-009688?logo=fastapi&logoColor=white)

[✨ پیش‌نمایش زنده](https://arshanhp.github.io/hazereno/preview.html) · [🎯 قابلیت‌ها](#-قابلیت‌ها) · [🧠 مدل‌های-چهره](#-مدل‌های-چهره) · [🚀 راه‌اندازی](#-راه‌اندازی-محلی) · [📚 API](docs/API.md)

</div>

---

## 👀 پیش‌نمایش تعاملی

پیش‌نمایش مستقل HTML شامل داشبوردهای **مدیر، استاد و دانشجو** است. نقش را عوض کنید، منوها را باز کنید و جریان‌های نمونه را ببینید.

**[🚀 باز کردن پیش‌نمایش زنده در GitHub Pages](https://arshanhp.github.io/hazereno/preview.html)**  
بدون نصب یا دانلود، نقش مدیر، استاد یا دانشجو را در مرورگر انتخاب کنید. پیش‌نمایش فقط داده آزمایشی دارد.

[⬇️ دریافت فایل HTML](https://github.com/Arshanhp/hazereno/raw/refs/heads/main/docs/preview.html?download=1) · [مشاهده سورس](docs/preview.html)

<details>
<summary>🛡️ تصویر پنل مدیر</summary>

![پیش‌نمایش داشبورد مدیر](docs/assets/preview-admin.png)

</details>

<details>
<summary>👨‍🏫 تصویر پنل استاد</summary>

![پیش‌نمایش داشبورد استاد](docs/assets/preview-teacher.png)

</details>

<details>
<summary>🎓 تصویر پنل دانشجو</summary>

![پیش‌نمایش داشبورد دانشجو](docs/assets/preview-student.png)

</details>

## ✨ قابلیت‌ها

| بخش | امکانات |
|---|---|
| 🎓 **دانشجو** | ثبت‌نام با رضایت و ۳ تا ۵ نمونه چهره، مشاهده کلاس‌ها و سوابق، ثبت حضور با کد جلسه، مشاهده پیام‌ها و درخواست غیبت موجه |
| 👨‍🏫 **استاد** | ساخت درس و جلسه، مدیریت دفتر دانشجویان، تنظیم مدت جلسه و محدوده GPS، ثبت دستی حضور و تأخیر یا غیبت با دلیل، بررسی درخواست‌های موجه |
| 🛡️ **مدیر** | داشبورد آماری، ایجاد و مدیریت حساب استادان، جست‌وجو و مدیریت دانشجویان، مسدودسازی حساب و مشاهده وضعیت مدل فعال |
| 📍 **ثبت حضور** | کد ثابت یا چرخشی جلسه، بررسی موقعیت مکانی در صورت فعال‌بودن، امکان رد GPS با اجازه استاد، چالش تصادفی انگشت و جهت سر |
| 📷 **شواهد کلاس** | ثبت عکس محیط کلاس با دوربین پشت، بارگذاری عکس تخته و بازبینی شواهد توسط استاد |
| 💬 **ارتباطات** | پیام درس و اعلان داخل برنامه یا تلگرام، اتصال کانال درس، خلاصه متنی و ویس توضیحی اختیاری با رضایت دانشجو |
| 📊 **گزارش‌ها** | خروجی CSV و Excel، آمار وضعیت حضور و غیبت موجه، مشاهده تلاش‌های ثبت حضور و گزارش دفتر درس |
| 📱 **تجربه موبایل** | رابط فارسی راست‌به‌چپ، چیدمان واکنش‌گرا، پیش‌نمایش دوربین درون‌صفحه، مدیریت دسترسی و آزادسازی دوربین |

## 🔄 مسیر ثبت حضور

1. دانشجو از طریق Telegram Mini App وارد می‌شود و نمونه‌های مرجع چهره را با رضایت ثبت می‌کند.
2. کد جلسه را وارد می‌کند و در صورت نیاز موقعیت مکانی بررسی می‌شود.
3. عکس محیط کلاس را ثبت می‌کند.
4. چالش تعداد انگشت و چرخش سر را با دوربین جلو انجام می‌دهد.
5. سرور نتیجه چالش و شباهت بردار چهره را بررسی می‌کند و وضعیت حضور ثبت می‌شود.
6. استاد سوابق و گزارش‌ها را می‌بیند و پس از پایان جلسه غیبت‌های باقی‌مانده ثبت می‌شوند.

## 🧠 مدل‌های چهره

حاضرینو چهار پروفایل ONNX برای استخراج بردار چهره دارد. در هر استقرار یک مدل فعال است و بردارهای مرجع و حضور باید با همان مدل ساخته شوند.

| مدل | شناسه `FACE_MODEL_ID` | فایل در `frontend/models/face/` | ابعاد |
|---|---|---|---:|
| **Buffalo S/SC · MobileFaceNet** | `arcface-mobilefacenet-w600k-v1` | `w600k_mbf.onnx` | 512 |
| **SFace INT8** | `sface-2021dec-int8-v1` | `sface_2021dec_int8.onnx` | 128 |
| **EdgeFace XS** | `edgeface-xs-gamma06-v1` | `edgeface_xs_gamma_06.onnx` | 512 |
| **EdgeFace XXS** | `edgeface-xxs-v1` | `edgeface_xxs.onnx` | 512 |

تشخیص موقعیت و نقاط چهره با Human.js انجام می‌شود و استخراج بردار با ONNX Runtime Web روی دستگاه اجرا می‌شود. پروفایل Buffalo از بخش شناسایی `w600k_mbf.onnx` استفاده می‌کند. آشکارساز SCRFD و سایر اجزای بسته Buffalo در پروژه فعال نیستند.

### 📦 تهیه وزن‌ها و مجوز

وزن مدل‌ها همراه مخزن توزیع نمی‌شوند. مجوز کد پروژه به وزن‌ها تسری ندارد.

- [InsightFace](https://github.com/deepinsight/insightface) برای Buffalo S/SC. مجوز وزن‌های آماده ممکن است استفاده را به پژوهش محدود کند.
- [OpenCV Zoo SFace INT8](https://github.com/opencv/opencv_zoo/blob/main/models/face_recognition_sface/face_recognition_sface_2021dec_int8.onnx) با مجوز اعلام‌شده Apache-2.0 در پوشه مدل. شرایط داده آموزشی و کاربرد خود را بررسی کنید.
- [EdgeFace](https://github.com/otroshi/edgeface) برای XS و XXS. مجوز مخزن کد BSD-3-Clause است. شرایط checkpoint و داده آموزشی را جداگانه بررسی کنید.

برای بررسی ورودی و خروجی فایل ONNX، `numpy` و `onnxruntime` را در محیط مجازی نصب کنید.

```bash
python scripts/check_face_model.py sface-2021dec-int8-v1 frontend/models/face/sface_2021dec_int8.onnx
```

برای تبدیل checkpoint مجاز EdgeFace، مخزن رسمی آن را محلی دریافت کنید و وابستگی‌های PyTorch، torchvision و timm را همراه `onnx`، `onnxruntime` و `numpy` نصب کنید.

```bash
python scripts/export_edgeface.py --source /path/to/edgeface --checkpoint /path/to/edgeface_xxs.pt --variant edgeface_xxs --output frontend/models/face/edgeface_xxs.onnx
```

برای XS از `--variant edgeface_xs_gamma_06` استفاده کنید. صادرکننده خروجی ONNX را با PyTorch مقایسه می‌کند. شناسه مدل را در تنظیمات سرویس قرار دهید. `FACE_MODEL_SHA256` برای بررسی اختیاری یکپارچگی فایل فعال است. تغییر شناسه مدل نیاز به ثبت مجدد چهره ایجاد می‌کند. هنگام تعویض وزن با همان شناسه، ثبت مجدد نمونه‌ها را برنامه‌ریزی کنید.

---

## 🧩 معماری

| لایه | فناوری |
|---|---|
| رابط کاربری | React 18 · TypeScript · CSS RTL |
| سرویس | Python · FastAPI · Uvicorn |
| ذخیره‌سازی | SQLite · فایل‌های رسانه |
| پردازش روی دستگاه | Human.js · ONNX Runtime Web · MediaPipe Hands |
| ارتباط | Telegram Bot API · Telegram Mini App |
| استقرار | Ubuntu · Nginx · HTTPS · systemd |

```text
backend/
  api/routers/     مسیرهای دانشجو، استاد، مدیر و گزارش‌ها
  services/        قوانین حضور، مدل چهره، اعلان و غیبت موجه
  features/        تنظیمات قابل توسعه هر درس
web/src/           سورس React و TypeScript
frontend/          خروجی استاتیک و موتور چهره
deploy/            نصب، Nginx و سرویس‌های systemd
scripts/           بررسی و تبدیل مدل ONNX
tests/             آزمون مرورگر و مسیر چهره
docs/              مستندات API و پیش‌نمایش HTML
```

## 🚀 راه‌اندازی محلی

پیش‌نیازها Python 3.10+، Node.js 22+ و Bash برای نصب کتابخانه‌های مرورگر هستند.

```bash
python -m venv .venv
source .venv/bin/activate
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt pytest httpx
bash deploy/fetch_human.sh frontend/human
bash deploy/fetch_client_models.sh
```

وزن مجاز مدل را طبق جدول بالا نصب کنید. سپس از ریشه پروژه در Linux اجرا کنید.

```bash
export BOT_TOKEN='YOUR_TELEGRAM_BOT_TOKEN'
export DB_PATH="$PWD/work-data/attendance.db" PHOTO_DIR="$PWD/work-data/photos"
export FRONTEND_DIR="$PWD/frontend"
mkdir -p work-data
cd backend
uvicorn main:app --host 127.0.0.1 --port 8000
```

<details>
<summary>🛠️ توسعه فرانت‌اند</summary>

```bash
cd web
npm ci
npm run dev
```

رابط توسعه روی پورت 5173 اجرا می‌شود و درخواست‌های API را به پورت 8000 می‌فرستد. برای ساخت خروجی استاتیک `npm run build` را اجرا کنید. ورود دانشجو به داده امضاشده تلگرام نیاز دارد. `ALLOW_DEV_AUTH=1` فقط برای توسعه محلی است.

</details>

<details>
<summary>☁️ استقرار روی Ubuntu</summary>

نصب‌کننده در [deploy/install.sh](deploy/install.sh) سرویس API، ربات، Nginx، HTTPS و پشتیبان‌گیری را تنظیم می‌کند. پیش از اجرا دامنه و تنظیمات نمونه را بررسی کنید.

```bash
sudo DOMAIN=attendance.example.com EMAIL=admin@example.com bash deploy/install.sh
```

تنظیمات محرمانه در `/etc/attendance.env` نگه‌داری می‌شوند. وزن مجاز مدل را در مسیر `/var/www/attendance/frontend/models/face/` قرار دهید و شناسه مدل را در محیط سرویس تنظیم کنید. برای ساخت حساب مدیر از ابزار `attendance-manage create-admin USERNAME` استفاده کنید.

</details>

## 🧪 آزمون‌ها

```bash
# از ریشه پروژه
cd backend && python -m pytest -q
# دوباره از ریشه پروژه
node --test tests/*.test.cjs
cd web
npm ci
npm run typecheck
npm run build
npm run test:mobile
npm run test:camera
```

آزمون‌های مرورگر به Chrome یا Chromium نیاز دارند. در صورت نیاز مسیر اجرایی را در `CHROME_PATH` قرار دهید. آزمون موبایل ناوبری چهار نقش و عرض صفحه را بررسی می‌کند. آزمون دوربین با دستگاه شبیه‌سازی‌شده، پیش‌نمایش و ثبت عکس کلاس را می‌سنجد. گردش واقعی دوربین و GPS در Telegram WebView به آزمون روی Android و iPhone نیاز دارد.

## 🔐 حریم خصوصی و امنیت

- بردار چهره داده زیست‌سنجی است. رضایت آگاهانه، کنترل دسترسی، مدت نگهداری و سیاست حذف را پیش از بهره‌برداری مشخص کنید.
- تصویر مرجع چهره در مرورگر پردازش می‌شود و بردار ویژگی به سرور ارسال می‌شود. عکس کلاس و ویس اختیاری سیاست نگهداری جداگانه دارند.
- احراز هویت تلگرام با بررسی امضای `initData` در سرور انجام می‌شود. دسترسی استاد و مدیر نیز در API کنترل می‌شود.
- چالش‌های مرورگر و GPS قابل جعل هستند. برای کاربرد حساس، ارزیابی امنیتی مستقل و امکان بازبینی دستی ضروری است.
- دوربین به HTTPS و مجوز دستگاه و WebView نیاز دارد. آستانه شباهت چهره را با داده واقعی کالیبره کنید.

## 📚 مستندات

- [قرارداد مسیرهای API](docs/API.md)
- [راهنمای بررسی رابط](docs/FRONTEND-QA.md)
- [پیش‌نمایش سه نقش](docs/preview.html)
- [نمونه تنظیمات سرویس](deploy/attendance.env.example)

مسیر `/api/health` وضعیت سرویس و `/api/ready` وجود فایل مدل فعال را گزارش می‌کند.

## 📄 مجوز

کد حاضرینو تحت [MIT](LICENSE) منتشر شده است. کتابخانه‌ها و وزن‌های مدل تابع مجوزهای مستقل خود هستند.

<div align="center">

**حاضرینو** · ساخته‌شده برای تجربه روان‌تر حضور و غیاب آموزشی

</div>
