# EVAL Phase 3: secure teacher subdomain
Branch: claude/fase-3-subdominio (from codex/team-main 57e5828). Delivery: feature-branch-chain, local work-unit commits only; no push or PR.
Runner: PHPUnit Unit and auth suite (disposable eval_auth_test), Node dev-runtime tests, frontend tests and build; k6 on eval_carga (AC power) for regression.

## Specs
- S1: Exit condition from the audit plan: "Salida: un alumno que se equivoca no bloquea a su salón, y desde Internet solo responden rutas de docente detrás de Cloudflare Access."
- S2: A1 per OpenSpec `teacher-subdomain-security`: failed password logins limited per account (5 / 300 s) and per device (30 / 300 s); successes do not count; a success clears the account bucket.
- S3: Real client address: proxy-owned `x-eval-client-ip` behind the Node proxy (trusted only with the proxy key), `REMOTE_ADDR` under IIS, verified `Cf-Connecting-IP` on the external host.
- S4: Student quick login: per-device PIN bucket (20 / 300 s) replaces the school-wide bucket; per-student PIN lock stays; QR per device.
- S5: Every 429 `too_many_attempts` carries `Retry-After`; the login screen shows the wait.
- S6: External host (`EVAL_EXTERNAL_HOSTS`): valid Cloudflare Access RS256 token (aud, iss, exp) verified in PHP for both runtimes, else 403 `access_required` before routing.
- S7: External host serves only the approved teacher allowlist (without `/student-access/*`); teacher-only login (others 401 `invalid_credentials`); everything else 404.

## Tasks
- T1 [S3] inline — proxy client address (OpenSpec 1.1).
- T2 [S2,S5] inline — password login buckets and Retry-After (1.2).
- T3 [S4,S5] inline — quick-login per-device limits and frontend wait message (1.3, 1.4).
- T4 [S6] inline — Access token verifier (2.1).
- T5 [S6,S7] inline — external host gate and front ends (2.2, 2.3).
- T6 [S1] inline — configuration, operator docs, exit check (2.4, 3.1, 3.2).

## Log
- L1 (2026-11-27): "continua con las demas fases". Phase plan recovered from an earlier session; A1/A2 wording lost with HANDOFF-CODEX.md. User confirmed the reading: "Sí, es eso".
- L2 (2026-11-27): OpenSpec change `teacher-subdomain-security` written; user approved requirements, design and the three recommended decisions: "Aprobar así" (verify in PHP; no `/student-access/*` on the Internet; thresholds as specified).
- L3: Auth feature suite needs a disposable `eval_auth_test` with `eval_u1_migration`/`eval_u1_runtime` (none existed). Create them locally with random passwords kept outside the repository.
