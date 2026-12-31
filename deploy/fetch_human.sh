#!/usr/bin/env bash
# دانلود Human.js و مدل‌ها از npm و قرار دادنشان کنار سایت (/human/).
# مزیت: دانشجوها وابسته به CDN خارجی نیستند و بارگذاری سریع‌تر/پایدارتر می‌شود.
# اگر نصب این فایل‌ها ناموفق باشد، تشخیص چهره تا نصب مجدد موتور محلی کار نمی‌کند؛ CDN خارجی استفاده نمی‌شود.
set -euo pipefail

DEST="${1:-/var/www/attendance/frontend/human}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# نسخه دقیق را ثابت نگه می‌داریم تا مدل/بردار چهره بین آپدیت‌ها ناخواسته تغییر نکند.
VERSION="3.3.6"
TARBALL="https://registry.npmjs.org/@vladmandic/human/-/human-${VERSION}.tgz"
echo "→ دانلود Human.js ${VERSION}: $TARBALL"
curl -fsSL "$TARBALL" -o "$TMP/human.tgz"
tar -xzf "$TMP/human.tgz" -C "$TMP"

if [[ ! -f "$TMP/package/dist/human.js" || ! -d "$TMP/package/models" ]]; then
  echo "ساختار بسته npm با انتظار نمی‌خواند (dist/human.js یا models/ پیدا نشد)." >&2
  exit 1
fi

mkdir -p "$DEST/models"
cp "$TMP/package/dist/human.js" "$DEST/human.js"
cp -r "$TMP/package/models/." "$DEST/models/"
chmod -R a+rX "$DEST"
echo "✓ Human.js و مدل‌ها در $DEST قرار گرفتند ($(du -sh "$DEST" | cut -f1))"
