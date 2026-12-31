#!/usr/bin/env bash
# نصب کامل روی Ubuntu 24.04 (روی سرور تازه، با کاربر root).
#
# استفاده (از داخل پوشه پروژه‌ای که روی سرور آپلود کرده‌ای):
#   sudo DOMAIN=attendance.example.com EMAIL=you@example.com bash deploy/install.sh
# اگر BOT_TOKEN را ندهی، در حین نصب می‌پرسد (در تاریخچه شل ذخیره نمی‌شود).
set -euo pipefail

[[ $EUID -eq 0 ]] || { echo "با root اجرا کن (sudo)."; exit 1; }

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP=/var/www/attendance
DATA=/var/lib/attendance
ENV_FILE=/etc/attendance.env

DOMAIN="${DOMAIN:-}"
EMAIL="${EMAIL:-}"
[[ -n "$DOMAIN" ]] || read -rp "دامنه (مثلاً attendance.example.com): " DOMAIN
[[ -n "$EMAIL"  ]] || read -rp "ایمیل برای گواهی Let's Encrypt: " EMAIL
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "دامنه معتبر نیست."; exit 1; }

if [[ ! -f "$ENV_FILE" ]]; then
  if [[ -z "${BOT_TOKEN:-}" ]]; then
    read -rsp "توکن ربات (از @BotFather): " BOT_TOKEN; echo
  fi
  [[ "$BOT_TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || { echo "فرمت توکن ربات درست نیست."; exit 1; }
fi

echo "== بررسی DNS =="
RESOLVED="$(getent ahostsv4 "$DOMAIN" | awk '{print $1; exit}' || true)"
LOCAL_IPS="$(hostname -I 2>/dev/null || true)"
if [[ -z "$RESOLVED" ]]; then
  echo "هشدار: دامنه $DOMAIN هنوز به هیچ IP اشاره نمی‌کند؛ certbot شکست می‌خورد."
elif [[ " $LOCAL_IPS " != *" $RESOLVED "* ]]; then
  echo "هشدار: دامنه به $RESOLVED اشاره می‌کند ولی IPهای این سرور: $LOCAL_IPS"
  echo "       (اگر پشت NAT/شناور IP هستی طبیعی است؛ وگرنه رکورد A را اصلاح کن.)"
fi

echo "== نصب بسته‌ها =="
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y python3 python3-venv python3-pip nginx certbot python3-certbot-nginx \
                   sqlite3 ufw curl ca-certificates tzdata ffmpeg

echo "== کاربر و پوشه‌ها =="
id attendance >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin attendance
install -d -m 755 "$APP" "$APP/backend" "$APP/frontend" "$APP/docs"
install -d -o attendance -g attendance -m 750 "$DATA" "$DATA/photos"

echo "== کپی فایل‌ها =="
cp -a "$SRC/backend/." "$APP/backend/"
cp -a "$SRC/frontend/." "$APP/frontend/"
cp -a "$SRC/docs/." "$APP/docs/"
find "$APP" -name '__pycache__' -type d -prune -exec rm -rf {} + 2>/dev/null || true
chown -R root:root "$APP"
chmod -R a+rX "$APP"

echo "== محیط پایتون =="
python3 -m venv "$APP/backend/.venv"
"$APP/backend/.venv/bin/pip" install --quiet --upgrade pip
"$APP/backend/.venv/bin/pip" install --quiet -r "$APP/backend/requirements.txt"

echo "== فایل تنظیمات =="
if [[ ! -f "$ENV_FILE" ]]; then
  sed -e "s|^BOT_TOKEN=.*|BOT_TOKEN=${BOT_TOKEN}|" \
      -e "s|^APP_URL=.*|APP_URL=https://${DOMAIN}|" \
      "$SRC/deploy/attendance.env.example" > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "ساخته شد: $ENV_FILE"
else
  echo "از قبل وجود دارد؛ دست نخورد: $ENV_FILE"
fi

echo "== نصب محلی موتورهای مرورگر =="
# The app is intentionally same-origin only: Human.js, ONNX Runtime and MediaPipe are served by this VPS.
bash "$SRC/deploy/fetch_human.sh" "$APP/frontend/human"
bash "$SRC/deploy/fetch_client_models.sh" "$APP/frontend"

if [[ ! -s "$APP/frontend/models/face/w600k_mbf.onnx" ]]; then
  echo "هشدار مهم: وزن مدل چهره در بسته توزیع نمی‌شود. فایل دارای مجوز مناسب را در مسیر زیر قرار بده:"
  echo "  $APP/frontend/models/face/w600k_mbf.onnx"
  echo "ثبت‌نام/تشخیص چهره تا زمان نصب مدل آماده نخواهد بود."
fi

chown -R root:root "$APP/frontend"
chmod -R a+rX "$APP/frontend"

echo "== سرویس‌ها =="
install -m 644 "$SRC/deploy/attendance.service" /etc/systemd/system/attendance.service
install -m 644 "$SRC/deploy/attendance-bot.service" /etc/systemd/system/attendance-bot.service
systemctl daemon-reload
systemctl enable attendance attendance-bot >/dev/null
systemctl restart attendance attendance-bot

cat > /usr/local/bin/attendance-manage <<'WRAP'
#!/usr/bin/env bash
# مثال: attendance-manage create-teacher dr_alaeiyan
set -a; source /etc/attendance.env; set +a
cd /var/www/attendance/backend
exec runuser -u attendance -- /var/www/attendance/backend/.venv/bin/python manage.py "$@"
WRAP
chmod 755 /usr/local/bin/attendance-manage

cat > /etc/cron.daily/attendance-maintenance <<'CRON'
#!/usr/bin/env bash
# پشتیبان روزانه + پاک‌سازی عکس‌های قدیمی کلاس
set -a; source /etc/attendance.env; set +a
install -d -o attendance -g attendance -m 750 /var/backups/attendance
cd /var/www/attendance/backend
runuser -u attendance -- .venv/bin/python manage.py backup "/var/backups/attendance/$(date +%F).db" >/dev/null
find /var/backups/attendance -name '*.db' -mtime +14 -delete
runuser -u attendance -- .venv/bin/python manage.py purge-photos --days "${PHOTO_RETENTION_DAYS:-60}" >/dev/null
runuser -u attendance -- .venv/bin/python manage.py purge-media >/dev/null
CRON
chmod 755 /etc/cron.daily/attendance-maintenance

echo "== Nginx =="
sed "s|__DOMAIN__|${DOMAIN}|g" "$SRC/deploy/nginx.conf.template" > /etc/nginx/sites-available/attendance
ln -sf /etc/nginx/sites-available/attendance /etc/nginx/sites-enabled/attendance
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo "== فایروال =="
SSH_PORT="$(sshd -T 2>/dev/null | awk '/^port /{print $2; exit}')"
ufw allow "${SSH_PORT:-22}/tcp" >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw --force enable >/dev/null
echo "پورت SSH مجاز شد: ${SSH_PORT:-22}"

echo "== بررسی بک‌اند =="
sleep 2
curl -fsS http://127.0.0.1:8000/api/health && echo

echo "== HTTPS (Let's Encrypt) =="
if certbot --nginx -d "$DOMAIN" -m "$EMAIL" --agree-tos --no-eff-email --redirect -n; then
  curl -fsS "https://${DOMAIN}/api/health" && echo
else
  echo "هشدار: certbot ناموفق بود. DNS و پورت ۸۰ را بررسی و دوباره اجرا کن:"
  echo "  certbot --nginx -d $DOMAIN -m $EMAIL --agree-tos --redirect"
fi

cat <<DONE

✅ نصب تمام شد.

قدم بعدی:
  1) ساخت حساب استاد:   attendance-manage create-teacher YOUR_USERNAME
  2) در تلگرام ربات را باز کن و /start بزن (دکمه «ثبت حضور» باید ظاهر شود)
  3) پنل استاد:          https://${DOMAIN}/teacher.html   (یا در ربات /teacher)
  4) لاگ‌ها:             journalctl -u attendance -f   |   journalctl -u attendance-bot -f
  5) وزن مدل چهره با مجوز مناسب را در frontend/models/face/w600k_mbf.onnx قرار بده.
  6) مستند API:           $APP/docs/API.md
DONE
