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
- L4 (2026-11-27): T1 ebf602b, T2 7b61d0c, T3 fc04b5b, T4 528d1b8, T5 c561cc3 (includes the fix of the router namespace mangled in ebf602b, caught by the end-to-end probe), T6 d83432e. Unit 110/110; auth suite 37/38 (the failure is the pre-existing StudentAccessService DISTINCT/ORDER BY bug from the QR commits); dev-runtime Node pass; frontend 309/309 and build. End-to-end probe on 8544/eval_carga with a self-made Access key: 13/13 external and LAN checks as specified (the 14th returned 429 because a prior run locked that account, as designed). eval_carga migrated to 23 migrations (QR) with migrate-all.php. Load A/B on AC, back to back: base team-main 2214/1457/1239 ms 73.9 req/s, phase 3 2192/1477/1274 ms 72.1 req/s: no regression from phase 3, but both fail p95 < 2 s today versus 152 req/s earlier; environment cause not yet found.
- Pending: independent verifier (items 2 and 3), native review, the phase 2 throughput drop, the StudentAccessService bug, real Cloudflare tunnel/Access test with the user's account.
- L5 (2026-11-27): Laptop rebooted at 17:59 (MySQL and 8443 down; restored) and was on battery again afterwards (BatteryStatus 1), which explains today's slower load runs. Independent verifier: B1 (High) a teacher who also holds vice_principal/director_admin keeps those powers on the external host because commands re-read grants; B2 (Medium) limit check and count were not atomic (≈5 + workers − 1 guesses per window). Fixes: external host accepts only single-role teachers (login 401, session 403); LoginLimits reserves each attempt under a row lock before the check and releases it on success or pre-guess refusal; Cf-Connecting-IP trusted only from a loopback peer. Spec S7/design updated (requirement narrowed to single-role teachers). Tests RED→GREEN: auth suite 39/40 (pre-existing StudentAccessService failure), Unit 110/110, Node 33 pass / 1 skipped.
- L6 (2026-11-27): Verifier recheck limited to B1/B2: both fixed, nothing new blocks (Unit 110/110, Node 27/27 on its file set). Load A/B on AC power after the reboot, back to back, full phase 2 mix, 8 workers, zero errors, k6 exit 0: base team-main 285/199/491 ms 137.6 req/s; phase 3 265/148/50 ms 150.1 req/s. The earlier drop (≈72 req/s for both) was the reboot plus battery power, not code.
- L7 (2026-11-27): Native review of 11b6618..e73e88a: user granted consent; four lenses approved; acknowledged, lineage review-da9c075a426f8585, authority burned. Advisory, non-blocking: account key not normalized is not exploitable (local_credentials.login is varbinary(255), exact byte match); supervisor proxy env already passes EVAL_EXTERNAL_HOSTS. Worth doing later: log the reason behind 403 access_required (missing config, empty certificate set, aud/iss/exp, signature), certificate fetch stampede and temp-file cleanup in AccessCertificateCache, an integration test of the gate wiring in EvalHttpApplication, IIS index.php untested, and the design note about `x-eval-external` (not implemented, not needed).
- Exit condition S1: met locally (end-to-end probe, auth suite, load A/B). Pending outside this branch: real Cloudflare tunnel + Access test with the user's account, IIS at school, integration into team-main, and the pre-existing StudentAccessService DISTINCT/ORDER BY bug.
- L8 (2026-11-27): User: "Sí, integrar". Merge ee5c1fa (no conflicts) brings phase 3 into codex/team-main. On team-main: PHP Unit 110/110, auth suite 39/40 (pre-existing StudentAccessService failure), dev-runtime Node 34 pass / 1 skipped, frontend build and 309/309. 8443 restarted (8 workers, eval_institucional, localhost): root, session, health and WebP 200; unknown Host 400; QR route wired (400 for a malformed body). No failed-login probes against eval_institucional. The external host stays off until EVAL_EXTERNAL_HOSTS and the Access settings are configured. No push.
