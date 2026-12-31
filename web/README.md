# حاضرینو — فرانت‌اند React + TypeScript

این پوشه سورس رابط کاربری است؛ `frontend/` نسخهٔ قابل سرو توسط Nginx/Telegram Mini App را نگه می‌دارد. رابط شامل سه فضای نقش‌محور دانشجو، استاد و مدیر است. زبان رابط فارسی و جهت آن RTL است.

## توسعه

نیازمندی‌ها: Node.js 20+، npm و Python API حاضرینو روی `http://127.0.0.1:8000`.

```bash
npm install
npm run dev
```

Vite روی پورت `5173` اجرا می‌شود و `/api`, `/human`, `/onnxruntime`, `/mediapipe`, `/models` را به بک‌اند روی پورت ۸۰۰۰ پروکسی می‌کند. اسکریپت توسعه ابتدا TypeScript را کامپایل می‌کند، سپس تماشاگر TypeScript را فعال نگه می‌دارد و خروجی جدید را به Vite و پوشهٔ استاتیک سرور کپی می‌کند.

## Build و بررسی نوع‌ها

```bash
npm run typecheck
npm run build
```

`npm run build` فایل‌های قابل انتشار `frontend/hazereno.js` و `frontend/hazereno.css` را تولید/به‌روزرسانی می‌کند. فرانت‌اند در زمان اجرا به نصب npm یا build در سرور نیاز ندارد؛ React و ReactDOM از نسخهٔ محلی UMD در `frontend/vendor/` سرو می‌شوند. سورس TypeScript در `src/` است و build با `tsc` انجام می‌شود.

## ساختار

- `src/main.tsx`: صفحات و اجزای React نقش‌محور، داشبوردها، جزئیات جلسه و حضور.
- `src/api.ts`: احراز هویت TMA/Bearer، درخواست‌های JSON، بارگذاری و دریافت فایل.
- `src/face.ts`: اتصال به Human.js و FaceEngine، پردازش عکس و محاسبه cosine در دستگاه.
- `src/types.ts`: انواع داده برای API و UI.
- `src/styles.css`: طراحی واکنش‌گرا، RTL، پنل استاد/مدیر/دانشجو و فرم‌های موبایل.
- `public/vendor/`: کپی محلی React و ReactDOM؛ مجوز در `vendor/REACT-LICENSE.txt`.

## API و احراز هویت

قرارداد مسیرها و بدنه‌ها در `../docs/API.md` است. Mini App دانشجو باید از `Telegram.WebApp.initData` خام استفاده کند. استاد/مدیر با `POST /api/teacher/login` توکن می‌گیرند و درخواست‌ها را با `Authorization: Bearer ...` می‌فرستند.

## مدل‌های چهره

وزن `w600k_mbf.onnx` داخل بسته قرار ندارد. پیش از استفاده از ثبت چهره، مدل دارای مجوز مناسب را در `frontend/models/face/w600k_mbf.onnx` نصب کن. ابزارهای Human.js، ONNX Runtime Web و MediaPipe Hands را با اسکریپت‌های `../deploy/fetch_human.sh` و `../deploy/fetch_client_models.sh` در VPS نصب کن. تا وقتی این دارایی‌ها نصب نشده‌اند، قابلیت‌های دوربین و چهره در اجرای واقعی آماده نخواهند بود.

## تست

تایپ‌چک و build با دستورات بالا بررسی می‌شوند؛ تست‌های API در `../backend/test_smoke.py` قرار دارند. قبل از انتشار واقعی، مسیرهای دوربین/GPS و ارسال به Telegram/کانال باید روی دستگاه موبایل و Mini App واقعی بررسی شوند.
