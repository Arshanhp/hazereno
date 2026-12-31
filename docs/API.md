# مستند API سامانه حضور و غیاب

نسخهٔ این سند مطابق API پیاده‌سازی‌شده در همین بسته است. پایهٔ مسیرها `/api` است. همهٔ پاسخ‌های عادی JSON هستند؛ مسیرهای فایل، تصویر، صدا و خروجی CSV/XLSX محتوای باینری برمی‌گردانند.

## احراز هویت

- **دانشجو / Telegram Mini App:** هدر `Authorization: tma <Telegram.WebApp.initData>` را ارسال کنید. مقدار `initData` باید خام و کامل باشد؛ سرور امضای تلگرام و تاریخ آن را بررسی می‌کند. هویت را با `user.id` سمت مرورگر جایگزین نکنید.
- **استاد و مدیر:** `POST /api/teacher/login` یک توکن می‌دهد؛ در درخواست‌های بعدی از `Authorization: Bearer <token>` استفاده کنید. مدیر نیز همین فرم ورود را دارد و فقط اگر `is_admin=true` باشد مسیرهای `/api/admin/*` را می‌بیند.
- درخواست‌های فایل صوتی و تصویری نیز به همین هدر احراز هویت نیاز دارند.

### قالب خطای معمول

```json
{
  "detail": {
    "code": "face_mismatch",
    "message": "پیام قابل نمایش به کاربر",
    "retry": false
  }
}
```

خطاهای اعتبارسنجی FastAPI ممکن است به‌جای این ساختار، `detail` استاندارد فهرست خطاهای اعتبارسنجی را داشته باشند. کدهای متداول HTTP عبارت‌اند از `400` داده/قانون نامعتبر، `401` ورود لازم، `403` دسترسی ممنوع، `404` رکورد پیدا نشد، `409` تعارض/درخواست تکراری، `413` فایل بزرگ، `415` نوع فایل پشتیبانی‌نشده، `422` اعتبارسنجی فیلدها و `429` محدودیت تلاش.

## قراردادهای مهم داده

### بردار چهره

- `face_model`: شناسهٔ مدل؛ پیش‌فرض `arcface-mobilefacenet-w600k-v1`.
- `dimensions`: در این مدل ۵۱۲.
- ثبت اولیه و ثبت مجدد `face_embeddings` با ۳ تا ۵ بردار هم‌مدل و هم‌اندازه انجام می‌شود. عکس خام مرجع به API فرستاده نمی‌شود؛ پردازش تصویر و تولید بردار در مرورگر است.
- مقایسه فقط وقتی انجام می‌شود که `face_model` و ابعاد نمونهٔ جاری با پروفایل مرجع برابر باشند. در صورت تغییر مدل، پاسخ `/api/face-reference` دارای `requires_reregistration: true` می‌شود.
- آستانه از متغیر محیطی `FACE_THRESHOLD_<MODEL_ID_NORMALIZED>` خوانده می‌شود؛ آستانهٔ پیش‌فرض ArcFace در تنظیمات این پروژه `0.40` است. این مقدار باید با دادهٔ واقعی کالیبره شود و «درصد احتمال یکی‌بودن» نیست.

### وضعیت حضور

مقادیر اصلی: `present` (حاضر)، `late` (تأخیر)، `absent` (غایب)، `excused_absence` (غیبت موجه)، `not_marked` (جلسه هنوز برای دانشجو تعیین‌تکلیف نشده). وضعیت `not_marked` در جلسهٔ باز برای عضو دفتر درس نمایش داده می‌شود؛ غیبت نهایی پس از پایان جلسه و نبود رکورد حضور منظور می‌شود.

### تنظیم قابلیت برای هر درس

قابلیت‌ها در `backend/features/<feature_name>/feature.py` ثبت می‌شوند. هر قابلیت یک `key`، عنوان، تنظیمات پیش‌فرض و validator دارد. بستهٔ `features` زیرپوشه‌های قابلیت را هنگام import کشف می‌کند و تنظیمات هر درس در `course_feature_settings` ذخیره می‌شود. برای قابلیت `rotating_code` تنظیمات پیش‌فرض چنین است:

```json
{"enabled": false, "interval_seconds": 45}
```

بازهٔ پذیرفته‌شده `30` تا `60` ثانیه است. راز HMAC هر جلسه مستقل ساخته می‌شود. سرور کد بازهٔ جاری و بازهٔ قبلی را می‌پذیرد.

## فهرست کامل مسیرها

### دانشجو و ورود به جلسه

| متد و مسیر | احراز هویت | ورودی | خروجی موفق |
|---|---|---|---|
| `GET /api/health` | عمومی | ندارد | `{"status":"ok"}` |
| `GET /api/me` | Telegram | ندارد | `registered`; در صورت ثبت‌نام، `student.student_number`, `first_name`, `last_name` |
| `GET /api/face-reference` | Telegram | ندارد | `requires_reregistration`; اگر معتبر باشد `face_embeddings[]`, `face_model`, `dimensions`, `threshold`؛ در غیر این صورت `reason` و مدل مورد انتظار |
| `POST /api/face-reference` | Telegram | بدنهٔ `FaceRefresh` | `ok`, `model_name`, `dimensions`, `samples`؛ تاریخچهٔ حضور پاک نمی‌شود |
| `POST /api/register` | Telegram | بدنهٔ `Register` | `{"ok":true}` |
| `GET /api/my-classes` | Telegram | ندارد | آرایهٔ درس/جلسه‌های مرتبط، وضعیت، `session_active`, `rotating_code_enabled`, `rotating_code_interval_seconds`; در حالت کد چرخشی `session_code` تهی است |
| `DELETE /api/profile` | Telegram | ندارد | `ok`, `message`; حذف پروفایل دانشجو، بردارها، حضورها و فایل‌های مرتبط همان دانشجو |
| `GET /api/session/{code}` | Telegram | کد ثابت یا کد چرخشی | نام درس، کد درس، زمان باقی‌مانده، `already_attended`, تنظیم GPS/ویس/خلاصه و تنظیم کد چرخشی |
| `POST /api/location-check` | Telegram | بدنهٔ `LocationCheck` | `gps_required`, `within`, `accuracy_ok`, `max_accuracy`؛ برای GPS خاموش فاصله اجباری نیست |
| `POST /api/challenge` | Telegram | `{"session_code":"..."}` | `challenge_id`, `fingers` (۱ تا ۵)، `direction` (`left` یا `right`), `ttl` |
| `POST /api/attendance` | Telegram | بدنهٔ `Attendance` | `ok`, `class_name`, `time`, `distance`, `gps_skipped`, `similarity` |
| `GET /api/messages` | Telegram | ندارد | فهرست پیام‌ها/اعلان‌ها؛ پیام درخواست غیبت شامل `excuse_request` بعد از ارسال دلیل است |
| `POST /api/absences/{session_id}/excuse` | Telegram | `{"reason":"دلیل متنی با حداقل ۱۰ نویسه"}` | `ok`, `id`, `status="pending"`؛ درخواست دوم برای همان دانشجو/جلسه با `409` رد می‌شود |
| `POST /api/messages/{message_id}/read` | Telegram | ندارد | `{"ok":true}` |

#### بدنه‌های دانشجو

**`Register`** و **`FaceRefresh`**:

```json
{
  "student_number": "40123456",
  "first_name": "نام",
  "last_name": "نام‌خانوادگی",
  "consent": true,
  "face_model": "arcface-mobilefacenet-w600k-v1",
  "face_embeddings": [[0.01, 0.02, "..."], ["..."], ["..."]]
}
```

`Register` همهٔ فیلدهای بالا را می‌خواهد. `FaceRefresh` فقط `consent`, `face_model`, `face_embeddings` را می‌خواهد. نمونهٔ واقعی هر بردار باید ۵۱۲ مقدار عددی محدود و غیرتهی داشته باشد؛ نماد `...` بالا صرفاً برای کوتاه‌کردن مثال است و JSON قابل ارسال نیست.

**`LocationCheck`**:

```json
{"session_code":"123456","latitude":35.70,"longitude":51.40,"accuracy":20}
```

**`Attendance`** (نسخهٔ فعلی):

```json
{
  "challenge_id":"شناسه دریافتی از /api/challenge",
  "fingers_count":3,
  "head_direction":"left",
  "latitude":35.70,
  "longitude":51.40,
  "accuracy":20,
  "face_embedding":["..."],
  "face_model":"arcface-mobilefacenet-w600k-v1",
  "class_photo":"data:image/jpeg;base64,...",
  "gps_skip":false
}
```

`fingers_count` باید با عدد تصادفی ذخیره‌شده در چالش یکی باشد و `head_direction` باید با جهت چالش برابر شود. این دو فیلد همراه با مهلت و تعداد تلاش‌ها سمت سرور کنترل می‌شوند. `latitude`, `longitude`, `accuracy` زمانی الزامی‌اند که GPS اجباری باشد و مرحله با اجازهٔ استاد رد نشده باشد. `class_photo` داده‌نشانی JPEG عکس محیط کلاس است و در این تنظیمات اجباری است.

### ورود استاد و عملیات عمومی استاد

| متد و مسیر | احراز هویت | ورودی | خروجی موفق |
|---|---|---|---|
| `POST /api/teacher/login` | عمومی | `Login` | `token`, `username`, `is_admin` |
| `POST /api/teacher/logout` | Bearer | ندارد | `{"ok":true}` |
| `GET /api/teacher/me` | Bearer/TMA استاد مجاز | ندارد | `username`, `is_admin` |
| `GET /api/teacher/courses` | استاد | ندارد | آرایهٔ `{id,course_code,name}` |
| `POST /api/teacher/courses` | استاد | `Course` | `{id}` |
| `GET /api/teacher/sessions` | استاد | ندارد | جلسات اخیر، کد ثابت، شمار حاضر/تأخیر، فعال‌بودن و زمان باقی‌مانده |
| `POST /api/teacher/sessions` | استاد | `SessionCreate` | `{id,session_code}`؛ راز تصادفی مخصوص جلسه روی سرور ساخته می‌شود |
| `POST /api/teacher/students/{student_id}/ban` | استاد مالک دانشجو در کلاس خود | `Ban` | `ok`, `banned` |
| `POST /api/teacher/summaries/{summary_id}/review` | استاد مالک جلسه | `SummaryReview` | `ok`, `status` |

**`Login`**: `{"username":"prof","password":"..."}`. **`Course`**: `{"course_code":"CS-101","name":"نام درس"}`. **`SessionCreate`**: `{"course_id":1,"gps_required":false,"gps_skip_allowed":false,"latitude":35.7,"longitude":51.4,"radius":100,"duration_minutes":30}`. پیش‌فرض GPS خاموش است؛ اگر روشن شود، مختصات کلاس لازم است. **`Ban`**: `{"banned":true,"reason":"دلیل"}`. **`SummaryReview`**: `{"status":"reviewed","review_note":"یادداشت اختیاری"}` یا `needs_revision`.

### دفتر درس و تنظیمات قابلیت‌ها

| متد و مسیر | احراز هویت | ورودی | خروجی موفق |
|---|---|---|---|
| `GET /api/teacher/courses/{course_id}/roster` | مالک درس | ندارد | فهرست دفتر درس |
| `POST /api/teacher/courses/{course_id}/roster` | مالک درس | `RosterStudent` | `ok`, `id` |
| `GET /api/teacher/courses/{course_id}/feature-settings` | مالک درس | ندارد | قابلیت‌های ثبت‌شده، عنوان، `settings` و `defaults` |
| `PATCH /api/teacher/courses/{course_id}/feature-settings/{feature_key}` | مالک درس | `{"settings":{...}}` | `ok`, `key`, `settings` نرمال‌شده |
| `GET /api/teacher/courses/{course_id}/channel` | مالک درس | ندارد | `chat_id`, `title` |
| `PUT /api/teacher/courses/{course_id}/channel` | مالک درس | `CourseChannel` | `ok`, `chat_id`, `title` |
| `POST /api/teacher/courses/{course_id}/message` | مالک درس | `Message` | `ok`, `sent`, `total` |
| `POST /api/teacher/courses/{course_id}/channel/message` | مالک درس | `Message` | `{"ok":true}` |

`RosterStudent`: `{"student_number":"40123456","first_name":"نام","last_name":"نام‌خانوادگی","telegram_id":123456789}`؛ `telegram_id` اختیاری است. `CourseChannel`: `{"chat_id":"@my_channel","title":"اختیاری"}`؛ `chat_id` را می‌توان خالی گذاشت یا از شناسهٔ عددی کانال استفاده کرد. ربات باید در کانال مدیر و دارای مجوز ارسال باشد. `Message`: `{"body":"متن پیام"}`.

برای تنظیم کد چرخشی از مسیر عمومی قابلیت‌ها استفاده کنید، نه مسیر مخصوص کد چرخشی:

```http
PATCH /api/teacher/courses/1/feature-settings/rotating_code
Authorization: Bearer <token>
Content-Type: application/json

{"settings":{"enabled":true,"interval_seconds":30}}
```

### جلسه، کد نمایش، حضور دستی و غیبت موجه

| متد و مسیر | احراز هویت | ورودی | خروجی موفق |
|---|---|---|---|
| `GET /api/teacher/sessions/{session_id}` | مالک جلسه | ندارد | `session`, `count`, `total_records`, `present[]`, `attempts[]` |
| `POST /api/teacher/sessions/{session_id}/end` | مالک جلسه | ندارد | `ok`, `registered_absences`, `roster_absences`; جلسه را می‌بندد، غیبت‌های ثبت‌نشدهٔ دفتر را پایدار می‌کند و برای دانشجوی ثبت‌نام‌شده اعلان می‌فرستد |
| `GET /api/teacher/sessions/{session_id}/settings` | مالک جلسه | ندارد | تنظیمات جاری GPS، پیام صوتی، خلاصه و گزارش |
| `PATCH /api/teacher/sessions/{session_id}/settings` | مالک جلسه | بخشی از `SessionSettings` | `{"ok":true}` |
| `POST /api/teacher/sessions/{session_id}/manual-attendance` | مالک جلسه | `ManualAttendance` | `ok`, `student_number`, `status` |
| `GET /api/teacher/sessions/{session_id}/display-code` | مالک جلسه | ندارد | `rotation_enabled`, `current_code`, `previous_code`, `interval_seconds`, `seconds_until_rotation`؛ در حالت ثابت `previous_code=null` |
| `GET /api/teacher/sessions/{session_id}/absence-excuses` | مالک جلسه | ندارد | فهرست درخواست‌ها با دلیل دانشجو، وضعیت و اطلاعات بررسی |
| `POST /api/teacher/absence-excuses/{excuse_id}/review` | استاد مالک درس | `AbsenceExcuseReview` | `ok`, `status`, `attendance_status` |

`SessionSettings` فیلدهای اختیاری `latitude`, `longitude`, `radius`, `gps_required`, `gps_skip_allowed`, `roster_enabled`, `voice_message_enabled`, `summary_enabled`, `publish_audio`, `report_chat_id`, `publish_mode` (`each`, `final`, `both`, `off`), `retention_days` را می‌پذیرد.

`ManualAttendance`:

```json
{"student_number":"40123456","status":"absent","reason":"ثبت دستی با دلیل"}
```

`student_number` یا `student_id` لازم است؛ `status` یکی از `present`, `absent`, `late` و `reason` الزامی است. اگر دانشجوی ثبت‌نام‌شده غایب ثبت شود، اعلان داخل برنامه و ارسال تلاش‌شده به تلگرام ایجاد می‌شود.

`AbsenceExcuseReview`: `{"status":"approved","review_note":"توضیح اختیاری"}` یا `{"status":"rejected","review_note":"..."}`. هر دانشجو فقط یک درخواست برای هر جلسه می‌تواند بفرستد؛ درخواست بررسی‌شده دوباره قابل بررسی نیست. تأیید وضعیت attendance را `excused_absence` می‌کند و به دانشجو نتیجه می‌فرستد؛ رد، وضعیت `absent` را نگه می‌دارد.

### ویس توضیحی، خلاصه و پیام

| متد و مسیر | احراز هویت | ورودی | خروجی موفق |
|---|---|---|---|
| `POST /api/voice/submit/{session_code}` | Telegram | `multipart/form-data`: `file`, `consent=true` | `ok`, `status="pending_review"`, `message` |
| `POST /api/summary/submit/{session_code}` | Telegram | `{"body":"خلاصه‌ای با حداقل ۱۰ نویسه"}` | `ok`, `status="pending"`, `message` |
| `GET /api/teacher/sessions/{session_id}/summaries` | مالک جلسه | ندارد | فهرست خلاصه‌ها و وضعیت بررسی |
| `GET /api/teacher/sessions/{session_id}/voice-submissions` | مالک جلسه | ندارد | فهرست ویس‌ها بدون امتیاز شباهت صدا |
| `GET /api/teacher/voice/{submission_id}/audio` | مالک درس | ندارد | باینری صوتی |
| `POST /api/teacher/voice/{submission_id}/review` | مالک درس | `{"status":"reviewed","review_note":"..."}` یا `rejected` | `ok`, `status`؛ بر حضور اثر نمی‌گذارد |
| `POST /api/teacher/students/by-number/{student_number}/message` | استاد مرتبط با دانشجو | `Message` | `{"ok":true}` |

ویس توضیحی فقط پس از رضایت صریح ارسال می‌شود و فقط برای بررسی محتواست؛ هیچ نمونه‌برداری هویتی یا محاسبهٔ شباهت گوینده وجود ندارد. در تنظیم جلسه، `voice_message_enabled` دریافت را فعال می‌کند و `publish_audio` انتشار ویس در کانال را کنترل می‌کند. `StudentSummary` دارای فیلد `body` است؛ استاد با `/api/teacher/summaries/{summary_id}/review` می‌تواند وضعیت `reviewed` یا `needs_revision` و یادداشت خود را ثبت کند.

### گزارش‌ها و عکس‌ها

| متد و مسیر | احراز هویت | ورودی | خروجی موفق |
|---|---|---|---|
| `GET /api/teacher/sessions/{session_id}/export.csv` | مالک جلسه | ندارد | CSV با UTF-8 BOM برای ستون‌های فارسی؛ شامل `excused_absence` |
| `GET /api/teacher/sessions/{session_id}/export.xlsx` | مالک جلسه | ندارد | فایل XLSX با شیت `حضور و غیاب` و شیت `آمار وضعیت`؛ غیبت موجه مجزا شمرده می‌شود |
| `GET /api/teacher/sessions/{session_id}/roster-report` | مالک جلسه | ندارد | `total`, `present`, `late`, `absent`, `excused_absence`, `rows[]` |
| `POST /api/teacher/sessions/{session_id}/class-photo` | مالک جلسه | multipart `file` | `ok`, `message` |
| `GET /api/teacher/sessions/{session_id}/class-photo` | مالک جلسه | ندارد | فایل تصویر کلاس |
| `GET /api/teacher/sessions/{session_id}/photo/{student_id}` | مالک جلسه | ندارد | فایل عکس محیط کلاسِ ثبت‌شده توسط آن دانشجو |
| `POST /api/teacher/sessions/{session_id}/board-photo` | مالک جلسه | multipart `file` | `{"ok":true}` |
| `GET /api/teacher/sessions/{session_id}/board-photo` | مالک جلسه | ندارد | فایل عکس تخته |

برای upload عکس استاد و تخته، `file` باید JPEG، PNG یا WebP و حداکثر ۵ مگابایت باشد. برای عکس همراه حضور دانشجو از data URL فشردهٔ JPEG در بدنهٔ `Attendance` استفاده می‌شود.

### مدیریت

| متد و مسیر | احراز هویت | ورودی | خروجی موفق |
|---|---|---|---|
| `GET /api/admin/overview` | مدیر | ندارد | تعداد `teachers`, `students`, `courses`, `sessions` |
| `GET /api/admin/teachers` | مدیر | ندارد | فهرست استادان غیرمدیر با تعداد درس‌ها و وضعیت فعال |
| `POST /api/admin/teachers` | مدیر | `AdminTeacherCreate` | `ok`, `id` |
| `PATCH /api/admin/teachers/{teacher_id}` | مدیر | `{"active":true}` | `ok`, `active` |
| `DELETE /api/admin/teachers/{teacher_id}` | مدیر | ندارد | `{"ok":true}`؛ استاد حذف‌شونده نمی‌تواند حساب مدیر باشد |
| `GET /api/admin/students` | مدیر | query اختیاری `q=...` | حداکثر ۵۰۰ دانشجوی منطبق |
| `PATCH /api/admin/students/{student_id}` | مدیر | هر ترکیبی از `student_number`, `first_name`, `last_name` | `{"ok":true}` |
| `POST /api/admin/students/{student_id}/ban` | مدیر | `Ban` | `ok`, `banned` |
| `DELETE /api/admin/students/{student_id}` | مدیر | ندارد | `{"ok":true}`؛ پروفایل و فایل‌های دانشجو حذف می‌شوند |

`AdminTeacherCreate`: `{"username":"teacher_1","password":"حداقل ۸ نویسه"}`. برای فعال/غیرفعال‌کردن استاد، `active` بولی است. برای تغییر دانشجو فقط فیلدهای لازم ارسال شوند؛ شماره دانشجویی فقط عدد و ۳ تا ۲۰ رقم است.

## فهرست کوتاه مسیرها برای پیاده‌سازی فرانت‌اند

- همهٔ درخواست‌های دانشجویی از `api(...)` با هدر `Authorization: tma ...` ارسال شوند.
- پنل استاد پس از login توکن را در هدر Bearer می‌فرستد؛ توکن را در متن HTML یا URL قرار ندهید.
- برای کد پروژکتور `GET /api/teacher/sessions/{id}/display-code` را دوره‌ای بخوانید. کد قبلی نیز در بازهٔ مجاز پذیرفته است.
- فرم دلیل غیبت را فقط وقتی پیام دارای `kind="absence_excuse_prompt"` است و `excuse_request` هنوز وجود ندارد نشان دهید. بعد از ارسال، `GET /api/messages` وضعیت `pending`, `approved` یا `rejected` را برای جلوگیری از ارسال دوباره برمی‌گرداند.
- مقادیر `similarity` فقط خروجی شباهت کسینوسی‌اند و احتمال آماری هویت نیستند.
