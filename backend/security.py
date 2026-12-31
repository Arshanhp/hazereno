"""اعتبارسنجی initData تلگرام، هش رمز و محدودکننده نرخ درخواست."""
import hashlib
import hmac
import json
import secrets
import time
from urllib.parse import parse_qsl


class AuthError(Exception):
    pass


def verify_init_data(init_data: str, bot_token: str, max_age: int) -> dict:
    """initData امضاشده‌ی Mini App را طبق مستندات تلگرام بررسی می‌کند
    و دیکشنری کاربر (id, first_name, username, ...) را برمی‌گرداند."""
    if not bot_token:
        raise AuthError("BOT_TOKEN روی سرور تنظیم نشده است.")
    try:
        parsed_pairs = parse_qsl(init_data, keep_blank_values=True, strict_parsing=True)
        # Reject duplicate keys instead of silently accepting the last copy.
        if not parsed_pairs or len({k for k, _ in parsed_pairs}) != len(parsed_pairs):
            raise AuthError("initData تکراری یا خالی است.")
        pairs = dict(parsed_pairs)
    except (ValueError, TypeError):
        raise AuthError("initData نامعتبر است.")

    received_hash = pairs.pop("hash", None)
    if not received_hash:
        raise AuthError("initData امضا ندارد.")

    data_check_string = "\n".join(f"{k}={pairs[k]}" for k in sorted(pairs))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    calculated = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calculated, received_hash):
        raise AuthError("امضای initData درست نیست.")

    try:
        auth_date = int(pairs.get("auth_date", "0"))
        user = json.loads(pairs["user"])
        user["id"] = int(user["id"])
    except (KeyError, ValueError, TypeError):
        raise AuthError("اطلاعات کاربر در initData نیست.")

    current_time = time.time()
    age = current_time - auth_date
    if auth_date <= 0 or age > max_age:
        raise AuthError("نشست تلگرام منقضی شده؛ برنامه را دوباره باز کن.")
    if age < -60:
        raise AuthError("زمان اعتبارسنجی تلگرام معتبر نیست؛ ساعت سرور را بررسی کن.")
    if not isinstance(user, dict) or not isinstance(user.get("id"), int) or user["id"] <= 0:
        raise AuthError("شناسه کاربر تلگرام معتبر نیست.")
    return user


# ---------- رمز عبور استاد ----------
_ITERATIONS = 200_000


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, _ITERATIONS)
    return f"pbkdf2${_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, iters, salt_hex, digest_hex = stored.split("$")
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt_hex), int(iters)
        )
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


# یک هش ثابت برای اینکه زمان پاسخ با «کاربر ناموجود» لو نرود
DUMMY_HASH = hash_password("dummy-password-for-timing")


def new_token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class RateLimiter:
    """محدودکننده ساده‌ی درون‌حافظه‌ای (برای یک پروسه کافی است)."""

    def __init__(self, limit: int, window_seconds: int):
        self.limit = limit
        self.window = window_seconds
        self.hits: dict = {}

    def allow(self, key) -> bool:
        now = time.monotonic()
        recent = [t for t in self.hits.get(key, []) if now - t < self.window]
        if len(recent) >= self.limit:
            self.hits[key] = recent
            return False
        recent.append(now)
        self.hits[key] = recent
        if len(self.hits) > 5000:  # جلوگیری از رشد بی‌نهایت
            self.hits = {k: v for k, v in self.hits.items() if v and now - v[-1] < self.window}
        return True
