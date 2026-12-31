"""تنظیمات برنامه؛ همه‌چیز از متغیرهای محیطی خوانده می‌شود (فایل /etc/attendance.env)."""
import os


def _bool(name: str, default: str = "0") -> bool:
    return os.getenv(name, default).strip().lower() in ("1", "true", "yes", "on")


# توکن ربات از BotFather؛ برای اعتبارسنجی initData تلگرام لازم است.
BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
TEACHER_TELEGRAM_IDS = {x.strip() for x in os.getenv("TEACHER_TELEGRAM_IDS", "").split(",") if x.strip().isdigit()}

DB_PATH = os.getenv("DB_PATH", "/var/lib/attendance/attendance.db")
PHOTO_DIR = os.getenv("PHOTO_DIR", "/var/lib/attendance/photos")

# فقط برای تست محلی: اگر پر شود، خود FastAPI هم فایل‌های فرانت‌اند را سرو می‌کند.
FRONTEND_DIR = os.getenv("FRONTEND_DIR", "")

# بیشینه خطای قابل قبول GPS (متر)
MAX_GPS_ACCURACY = float(os.getenv("MAX_GPS_ACCURACY", "100"))

# چالش زنده: مهلت (ثانیه)، کمینه زمان معقول برای انجام (ثانیه)، بیشینه تلاش
CHALLENGE_TTL = int(os.getenv("CHALLENGE_TTL", "90"))
CHALLENGE_MIN_SECONDS = int(os.getenv("CHALLENGE_MIN_SECONDS", "3"))
CHALLENGE_MAX_ATTEMPTS = int(os.getenv("CHALLENGE_MAX_ATTEMPTS", "3"))

# حداکثر عمر initData تلگرام (ثانیه)
INIT_DATA_MAX_AGE = int(os.getenv("INIT_DATA_MAX_AGE", "86400"))

# عمر توکن ورود استاد (ثانیه)
TEACHER_TOKEN_TTL = int(os.getenv("TEACHER_TOKEN_TTL", str(12 * 3600)))

# آیا عکس کلاس (دوربین پشت) اجباری است؟
REQUIRE_CLASS_PHOTO = _bool("REQUIRE_CLASS_PHOTO", "1")
MAX_PHOTO_BYTES = int(os.getenv("MAX_PHOTO_BYTES", "600000"))
MAX_TEACHER_PHOTO_BYTES = int(os.getenv("MAX_TEACHER_PHOTO_BYTES", "5242880"))

# فقط برای توسعه! اجازه می‌دهد بدون تلگرام با هدر "Authorization: dev <id>" وارد شوید.
# در سرور واقعی حتماً خاموش (0) بماند.
ALLOW_DEV_AUTH = _bool("ALLOW_DEV_AUTH", "0")

# تنظیمات مدل چهره؛ آستانهٔ هر مدل جداگانه است.
FACE_MODEL_ID = os.getenv("FACE_MODEL_ID", "arcface-mobilefacenet-w600k-v1").strip()
FACE_THRESHOLD_ARCFACE_MOBILEFACENET_W600K_V1 = float(os.getenv("FACE_THRESHOLD_ARCFACE_MOBILEFACENET_W600K_V1", "0.40"))
FACE_THRESHOLD = float(os.getenv("FACE_THRESHOLD", str(FACE_THRESHOLD_ARCFACE_MOBILEFACENET_W600K_V1)))
ARCFACE_MODEL_PATH = os.getenv("ARCFACE_MODEL_PATH", os.path.join(os.path.dirname(__file__), "..", "frontend", "models", "face", "w600k_mbf.onnx"))
FACE_MODEL_DIR = os.getenv("FACE_MODEL_DIR", os.path.join(os.path.dirname(__file__), "..", "frontend", "models", "face"))
FACE_MODEL_SHA256 = os.getenv("FACE_MODEL_SHA256", "").strip().lower()
