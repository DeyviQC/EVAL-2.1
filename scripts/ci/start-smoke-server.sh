#!/usr/bin/env bash
# CI only: start EVAL's local HTTPS runtime (php -S workers behind https-proxy.mjs) on the disposable
# CI database for the Playwright smoke test. Writes the SPKI pin and the UI URL to $GITHUB_ENV.
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
dev="$repo/.local/eval-dev"
mkdir -p "$dev/materials" "$dev/deliveries" "$dev/logs"
php "$repo/backend/dev-runtime/certificate.php" "$dev" > /dev/null

export EVAL_UNIT=Dev EVAL_DB_HOST=127.0.0.1 EVAL_DB_PORT=3307 EVAL_DB_NAME=eval_dev EVAL_DB_ROLE=runtime EVAL_DB_SSL_VERIFY=0
export EVAL_DB_USER=eval_dev_runtime EVAL_DB_PASSWORD="${EVAL_RUNTIME_PASSWORD:?runtime password required}"
export EVAL_VENDOR_DIR="$repo/backend/vendor" EVAL_UI_ENABLED=1 EVAL_MATERIAL_ROOT="$dev/materials" EVAL_LOG_DIR="$dev/logs"
export EVAL_RUNTIME_ORIGIN="https://127.0.0.1:8443"
export EVAL_PROXY_KEY="$(openssl rand -hex 32)" EVAL_RUNTIME_KEY="$(openssl rand -base64 32)"

for port in 18080 18081; do
  php -d display_errors=0 -S "127.0.0.1:$port" "$repo/backend/dev-runtime/router.php" > "$dev/logs/php-$port.log" 2>&1 &
done
node "$repo/backend/dev-runtime/https-proxy.mjs" 8443 18080,18081 "$dev/cert.pem" "$dev/key.pem" > "$dev/logs/proxy.log" 2>&1 &

for _ in $(seq 1 30); do
  if [ "$(curl -sk -o /dev/null -w '%{http_code}' https://127.0.0.1:8443/auth/session)" = 200 ]; then break; fi
  sleep 1
done
curl -skf -o /dev/null https://127.0.0.1:8443/auth/session

pin="$(openssl x509 -in "$dev/cert.pem" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64)"
{ echo "EVAL_TLS_SPKI=$pin"; echo "EVAL_UI_URL=https://127.0.0.1:8443"; } >> "${GITHUB_ENV:-/dev/null}"
echo "EVAL smoke runtime ready on https://127.0.0.1:8443"
