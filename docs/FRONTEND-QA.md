# گزارش بررسی فرانت‌اند حاضرینو

تاریخ بررسی: ۲۰۲۶-۱۰-۲۳

## بررسی‌های موفق

| بررسی | نتیجه |
|---|---|
| `npm run typecheck` در `web/` | موفق؛ بدون خطای TypeScript |
| `npm run build` در `web/` | موفق؛ `frontend/hazereno.js` و `frontend/hazereno.css` تولید شدند |
| `pytest -q` در `backend/` | ۲ تست موفق |
| `node --check frontend/hazereno.js` | موفق |
| `node --check frontend/face-engine.js` | موفق |
| سناریوی مرورگر استاد با API شبیه‌سازی‌شده | ورود، فهرست درس‌ها، تنظیمات قابلیت درس و کانال بدون خطای اجرای JavaScript |
| سناریوی مرورگر دانشجو با API شبیه‌سازی‌شده | نمایش داشبورد، ورود کد جلسه، ارسال درخواست غیبت موجه و تازه‌سازی پیام‌ها بدون خطای اجرای JavaScript |
| نمای موبایل با عرض ۳۹۰ پیکسل | `scrollWidth` برابر `innerWidth`؛ اسکرول افقی ناخواسته مشاهده نشد |

## محدودهٔ این بررسی

آزمون‌های مرورگر در یک محیط Chromium با APIهای شبیه‌سازی‌شده اجرا شدند؛ به همین دلیل، این بررسی‌ها تعامل UI و شکل درخواست‌ها را می‌سنجند و جایگزین تست اتصال به سرور واقعی نیستند. بازکردن URL محلی در ابزار مرورگر محدود شد، بنابراین یک تست end-to-end از طریق HTTP به API زنده ثبت نشده است.

دوربین واقعی داخل Telegram WebView، مجوز GPS، مدل‌های Human.js/MediaPipe/ONNX روی دستگاه، وزن ArcFace مجاز، ارسال واقعی عکس به کانال تلگرام، و جریان ورود رسمی تلگرام باید قبل از بهره‌برداری روی سرور staging و گوشی‌های Android/iOS آزمایش شوند.

## اجرای دوباره

```bash
cd web
npm run typecheck
npm run build
cd ../backend
pytest -q
node --check ../frontend/hazereno.js
node --check ../frontend/face-engine.js
```
