#!/usr/bin/env bash
# Configure Nginx to trust CF-Connecting-IP only when the TCP peer is a published Cloudflare network.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run as root." >&2; exit 1; }
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -fsSL https://www.cloudflare.com/ips-v4 -o "$TMP/ips-v4"
curl -fsSL https://www.cloudflare.com/ips-v6 -o "$TMP/ips-v6"
[[ -s "$TMP/ips-v4" && -s "$TMP/ips-v6" ]] || { echo "Cloudflare IP lists are empty; refusing to write config." >&2; exit 1; }
TARGET=/etc/nginx/conf.d/cloudflare-realip.conf
NEW="${TARGET}.new"
BACKUP="${TARGET}.backup"
{
  echo 'real_ip_header CF-Connecting-IP;'
  echo 'real_ip_recursive on;'
  while IFS= read -r cidr; do [[ -n "$cidr" ]] && printf 'set_real_ip_from %s;\n' "$cidr"; done < "$TMP/ips-v4"
  while IFS= read -r cidr; do [[ -n "$cidr" ]] && printf 'set_real_ip_from %s;\n' "$cidr"; done < "$TMP/ips-v6"
} > "$NEW"
chmod 644 "$NEW"
if [[ -f "$TARGET" ]]; then cp -a "$TARGET" "$BACKUP"; fi
mv "$NEW" "$TARGET"
if nginx -t; then
  systemctl reload nginx
  rm -f "$BACKUP"
  echo "Cloudflare real IP configuration installed."
else
  echo "Nginx test failed; restoring previous configuration." >&2
  if [[ -f "$BACKUP" ]]; then mv "$BACKUP" "$TARGET"; else rm -f "$TARGET"; fi
  nginx -t || true
  exit 1
fi
