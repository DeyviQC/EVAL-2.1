# Tasks: production server

- [x] 1. Shared composition `App\Http\EvalHttpApplication`; `dev-runtime/router.php` keeps only proxy validation (C2).
- [x] 2. `backend/public/index.php` + `backend/runtime/production-config.php` (eval.env mapping, host allowlist) and unit `Production` in `scripts/database.php` (C2).
- [x] 3. `EvalLog` JSON-lines logs (error/access, 30-day retention, error_log fallback); every 503 logs its correlation id with the cause (C3).
- [x] 4. `GET /health` (`App\Http\HealthCheck`) with ok/fail per check, 200/503 (A12).
- [x] 5. Global security headers in PHP, `https-proxy.mjs` and the IIS `web.config` (B3); env production/debug false (B1).
- [x] 6. Internal CA + renewable server certificate `deploy/windows/new-internal-ca.php` (A8, code part).
- [x] 7. Supervisor: `EVAL_WEB_SERVER=iis` (MySQL only), `EVAL_MYSQL_SERVICE`, `/health` watch with Windows events; `eval-control status` uses `/health` (A12, A14).
- [x] 8. `start-u1.ps1` treats a reused PID as stale (A14).
- [ ] 9. At school, as administrator: install URL Rewrite, run `install-mysql-service.ps1` and `install-iis.ps1`, install `CA-EVAL-para-tablets.crt` on the tablets, set the fixed IP (A8, C2, A14). **Untested scripts.**
- [ ] 10. Closure tests at school: power-cut test, tablets without certificate warnings, provoked error with its correlation id in `C:\EVAL\logs`.
