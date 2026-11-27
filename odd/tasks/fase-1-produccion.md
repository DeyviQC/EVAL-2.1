# Phase 1: production server

Objective: serve EVAL from IIS + FastCGI (PHP 8.4 NTS, OPcache) with error/access logs, /health, global security headers and reliable restart.
Branch: `claude/fase-1-produccion` (from `v0.9.0`, worktree `mercedeseval-worktrees/fase-1-produccion`). Delivery: local commits only, no push until kevin asks. Runners: PHPUnit (`backend/phpunit.xml`), `node --test backend/dev-runtime/tests/*.test.mjs` from repo root.

## Specs

- S1 (C2) Production entry point `backend/public/index.php` without the proxy key, sharing the composition with `router.php`; reads `C:\EVAL\config\eval.env` (or `EVAL_CONFIG`) with the same mapping as `Get-EvalDbEnvironment` and `Get-EvalOrigins`; unit `Production` in `scripts/database.php`. IIS site rooted at `C:\EVAL\www` populated by a publish script (frontend dist, web.config, index.php shim); URL Rewrite: existing file → static (`/assets/*` "Cache-Control immutable de 1 año", `index.html` no-store), "/" → index.html, rest → index.php. eval.env readable only by the IIS application identity (plus SYSTEM/Administrators). Closure: "el servidor arranca solo tras un corte de luz y atiende sin php -S ni Node."
- S2 (C3) "logs en JSON por línea, archivo diario en C:\EVAL\logs (EVAL_LOG_DIR; si no está, error_log()), retención de 30 días, el mismo correlation_id en la respuesta y en el log con la excepción completa, y un log de accesos con método, ruta sin query, estado y ms (sin contraseñas, cookies ni cuerpos)". Closure: "un error provocado deja una línea con su correlation_id."
- S3 (A8) Fixed name/certificate: internal CA installed once on tablets (or Let's Encrypt via Cloudflare DNS) and fixed server IP. School-only; ship scripts + docs, untested.
- S4 (A12) "GET /health sin sesión que pruebe la base (SELECT 1), que el almacenamiento de materiales/entregas sea escribible y el espacio libre (falla con menos de 2 GB). Que devuelva solo ok/fallo por chequeo, sin rutas ni versiones, con 200 o 503." Alert (Windows event log) on failure; supervisor/status use /health instead of /auth/session.
- S5 (A14) MySQL as a real Windows service, or at least the launcher clears a stale PID when no live process. Closure: unplug/replug test (school, untested).
- S6 (B1) env production and debug=false from configuration.
- S7 (B3) Global headers on every response: "X-Content-Type-Options nosniff, Referrer-Policy no-referrer, X-Frame-Options DENY, Permissions-Policy con camera=(self) ..., microphone=() y geolocation=()". No HSTS on the LAN.

## Tasks

| ID | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T1 | S2, S4, S6, S7 | inline | done (PHPUnit 85/85; live php -S: provoked 503 id in response, error log and access log) | 853343d |
| T2 | S1 | inline | done (php -S and php-cgi with IIS-like vars: /health 200, /auth/session 200, bad host 400) | 853343d |
| T3 | S1, S3, S4, S5 | inline | code done; IIS/service scripts parse-checked only, UNTESTED (admin + school) | commit 2 |
| T4 | all | inline | pending at school: power-cut, tablets, IIS | |

## Log

- L1 (2026-11-26, kevin): "no estoy en el colegio y no tengo el gogle drive del colegio todavia dejemos eso para despues y sobre el qr se esta trabajdno en una sesion paralela sino y sigamos con la siguiente fase la 1 mejor"
- L2: coordinator brief with C2, C3, A8, A12, A14, B1, B3 details (summarized in Specs); no push/PR without kevin.
- L3: baseline in this worktree: PHPUnit Unit 67/67 OK; node dev-runtime tests 14 pass / 16 fail (environmental: they look for `.local/runtime` inside the worktree).
- L4: decision: X-Frame-Options SAMEORIGIN instead of DENY, because ClassroomPresentation.tsx frames same-origin PDF materials; DENY would break classroom presentation.
- L5: verification: PHPUnit 85/85 (18 new). node dev-runtime 20 pass / 14 fail; the 14 are the baseline environmental failures (grant/capability/certificate tests need `.local/runtime` in the worktree); lifecycle live tests are flaky between runs. Proxy + dev router live: headers present, /health 200, invalid proxy request 400. start-u1 stale PID: new prints stale and continues; v0.9.0 threw "Recorded PID is not the owned isolated server". Internal CA: renewed leaf verifies against the same CA (openssl verify OK, CA:FALSE leaf).
- L6: found an existing IIS on this laptop with an empty test site at `C:/inetpub/eval-fastcgi-prueba` bound to 127.0.0.1:18443 (created 2026-11-20); not touched.
