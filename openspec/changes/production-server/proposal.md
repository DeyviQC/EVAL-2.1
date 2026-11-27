# Production server (phase 1)

## Decision

EVAL is served by **IIS + FastCGI** (PHP 8.4 NTS, OPcache) on Windows. This closes the open "IIS versus Apache" decision in favour of IIS, as chosen in kevin's phase plan (2026-11-26). Apache is not pursued. The step-A runtime (`php -S` workers behind `https-proxy.mjs`) stays available as a fallback (`EVAL_WEB_SERVER=node`).

## Outcome

- C2: `backend/public/index.php` is the production entry point, without the proxy key. It reads `eval.env` and shares the application composition (`App\Http\EvalHttpApplication`) with `dev-runtime/router.php`. The database unit is `Production`, not `Dev`.
- C3: JSON-lines logs in `EVAL_LOG_DIR` (`error-YYYY-MM-DD.log`, `access-YYYY-MM-DD.log`), kept for 30 days, falling back to `error_log()`. Every 503 carries a correlation id. The same id is written to the error log with the full exception chain (no call arguments) and to the access line. The access log records method, path without query, status and ms. It never records bodies, cookies or headers.
- A8: an internal CA (10 years) is installed once on the tablets. The server certificate is signed by it, is CA:FALSE, lasts 825 days and can be renewed without touching the tablets.
- A12: `GET /health` needs no session and checks database `SELECT 1`, writable materials/deliveries storage, and free disk space of at least 2 GB. It returns ok/fail per check (200/503) with no paths or versions. The supervisor polls it every 60 s and writes a Windows event (source `EVAL`, ids 1001/1000) when it fails twice in a row and when it recovers. `eval-control.ps1 status` also uses it.
- A14: MySQL can run as the Windows service `EVAL-MySQL` (delayed automatic start, restart on failure). The legacy launcher (`start-u1.ps1`) treats a recorded PID that belongs to another executable as stale instead of failing.
- B1: Laravel runs with `env=production` (`EVAL_APP_ENV`) and `debug=false` (`EVAL_APP_DEBUG`).
- B3: every response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: SAMEORIGIN` and `Permissions-Policy: camera=(self), microphone=(), geolocation=()`. There is no HSTS on the LAN.

## Deviations from the audit text

- `X-Frame-Options` is `SAMEORIGIN`, not `DENY`. `ClassroomPresentation.tsx` frames same-origin PDF materials, and `DENY` would break the classroom presentation.

## Not verified yet (needs administrator rights or the school network)

`install-iis.ps1`, `publish-iis.ps1` and `install-mysql-service.ps1` are untested. The certificate on the real tablets, the fixed IP and the power-cut test also remain. See `docs/operaciones/fase-1-servidor-produccion.md`.
