"""Per-course settings declaration for the rotating attendance code feature."""
from features.registry import register_feature

def _validate(settings: dict) -> dict:
    allowed={"enabled", "interval_seconds"}
    unknown=set(settings)-allowed
    if unknown: raise ValueError("تنظیم نامعتبر برای کد چرخشی: "+", ".join(sorted(unknown)))
    enabled=settings.get("enabled", False)
    interval=settings.get("interval_seconds", 45)
    if not isinstance(enabled, bool): raise ValueError("enabled باید true یا false باشد.")
    if isinstance(interval, bool) or not isinstance(interval, int) or not 30 <= interval <= 60:
        raise ValueError("بازهٔ چرخش باید بین ۳۰ تا ۶۰ ثانیه باشد.")
    return {"enabled":enabled, "interval_seconds":interval}

register_feature("rotating_code", "کد جلسهٔ چرخشی", {"enabled":False,"interval_seconds":45}, _validate)
