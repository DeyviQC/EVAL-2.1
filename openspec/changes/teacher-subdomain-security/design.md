# Design: teacher subdomain security

## A1: login limits that do not lock out a classroom

**Client address.**

- **Node runtime:** `https-proxy.mjs` already refuses every client `x-eval-*` header. It sets `x-eval-client-ip` from `request.socket.remoteAddress`, overwriting it on every request. `router.php` already requires a valid proxy key and a loopback `REMOTE_ADDR`; it maps that header into `REMOTE_ADDR` for the application. No forwarded-for header is ever trusted.
- **IIS runtime:** `public/index.php` keeps using `REMOTE_ADDR`.
- **Cloudflare:** requests on the external host use the verified `Cf-Connecting-IP`, because cloudflared connects from loopback. That header is accepted only after the Access token is valid (see A2).

**Password login** (`LocalSessionAuthentication`):

| Bucket | Key | Counts | Limit (default) | Cleared by |
| --- | --- | --- | --- | --- |
| Account | `sha256('login-account|' + login)` | failures | 5 per 300 s | a successful login for that account |
| Device | `sha256('login-device|' + client address)` | failures | 30 per 300 s | window expiry |

- Each attempt is reserved under a row lock before the password check, so parallel guesses cannot exceed a limit; a success (or a refusal before any guess) hands its place back. A request is refused when either bucket is full.
- Malformed bodies count against the device bucket only.
- Both buckets reuse `local_login_limits` (same columns, sha256 ids), so the table and migrations do not change. The A3 cleanup keeps working.
- Thresholds stay constructor arguments with these defaults; the auth feature tests use smaller values.

**Student quick login** (`StudentQuickLogin`):

- QR failures: per device, 30 per 60 s (key already per IP; it becomes correct once the address is real).
- PIN failures: per device, 20 per 300 s, replacing `student-pin|school`. The per-student PIN lock in `student_access_pins` (5 failures, 900 s) stays.

**Responses.** 429 `too_many_attempts` with `Retry-After: <seconds until the bucket window ends>`. `session.ts` reads it and shows "Demasiados intentos. Espera N segundos antes de volver a ingresar."

## A2: teacher routes only, behind Cloudflare Access

**Where the check runs.** In PHP (`EvalHttpApplication`), so that the same code protects the Node runtime and IIS. Front ends only let the external host through:

- `https-proxy.mjs` accepts a Host listed in `EVAL_EXTERNAL_HOSTS` exactly, with no port appended. For those requests only, it drops `x-forwarded-*`, `forwarded` and `cdn-loop` instead of refusing. It passes `cf-access-jwt-assertion` and `cf-connecting-ip` through, and sets `x-eval-external: 1`.
- `public/index.php` applies the same rule for IIS.
- LAN hosts keep refusing every forwarded header.

**Access token.**

- The token is `Cf-Access-Jwt-Assertion` (RS256), verified with `openssl_verify` and no new dependency.
- Required claims: `aud` contains `EVAL_ACCESS_AUD`; `iss` equals `https://<EVAL_ACCESS_TEAM_DOMAIN>`; `exp` is in the future and `nbf`/`iat` are not in the future, each with 60 s of leeway.
- Keys come from `https://<team>/cdn-cgi/access/certs`. They are cached in `EVAL_LOG_DIR/access-certs.json` for 1 hour and re-fetched once when a token names an unknown `kid`.
- Configuration missing, a fetch failure, or any invalid token: the request gets 403 `access_required` and never reaches routing.
- The Access email is not used for EVAL authorization. Teachers still log in with their EVAL account.

**Route allowlist on the external host.**

- Anonymous: `GET /auth/session`, `POST /auth/login`, `POST /auth/logout`.
- With a session whose actor has the teacher role:
  - **Account:** `/account`, `/account/bootstrap`, `/account/role`, `/account/overview`, `/account/password`, `/academic/navigation`.
  - **Courses:** `/academic/my-courses*`, `/academic/my-course-classrooms`.
  - **Materials:** `/academic/materials/{id}*`, `/academic/resource-weeks/*`.
  - **Activities and deliveries:** `/education/*`.
  - **Other:** `/notifications*`, `/supervision/*`, `/reports/classroom`.
  - The UI shell and its static assets.
- Everything else answers 404 `not_found` on that host. That covers `/users*`, catalog, enrollments, assignments, audit, director and vice-principal routes, `/student-access/*`, `/auth/qr-login` and `/auth/pin-login`.

**Roles.**

- On the external host, `POST /auth/login` succeeds only for an account whose single role is teacher. Supervision and account commands re-read role grants, so a teacher who is also vice principal or director would bring those powers along; such accounts use the LAN (verifier finding B1, 2026-11-27). Any other account gets the same 401 `invalid_credentials` as a wrong password, so roles are not revealed.
- A session created on a LAN host is not valid on the external host, because the `__Host-` cookie is host-bound. A request with a teacher session but without the teacher role in use is refused with 403 `teacher_role_required`.

## Open decisions (recommended default in bold)

1. Where to verify the Access token: **PHP, for both runtimes**, or only in the Node proxy.
2. Teacher routes on the Internet: **without `/student-access/*`** (printing student QR cards stays on the LAN), or including it.
3. Thresholds: **account 5 / 300 s, device 30 / 300 s, PIN device 20 / 300 s**, or other values.

## Verification

- Feature tests in the auth suite (`phpunit.auth.xml`, disposable `eval_auth_test`):
  - Six wrong passwords for student A from one address do not block student B from that address.
  - Device spraying is limited.
  - A success clears the account bucket.
  - `Retry-After` is present.
  - The PIN limit is per device.
- Unit tests for token verification: a valid token passes; wrong `aud`, wrong `iss`, expired, a bad signature, an unknown `kid`, `alg` other than RS256, and missing configuration each fail. All use a locally generated RSA key and no network.
- Feature or unit tests for the external allowlist:
  - A teacher route answers.
  - A director route, `/users` and QR login answer 404.
  - A non-teacher login answers 401.
  - A request without a token answers 403.
- Node tests:
  - The proxy sets `x-eval-client-ip` and lets a client value through under no condition.
  - The external host passes with its Cloudflare headers.
  - A LAN host still refuses forwarded headers.
- Load: re-run the phase 2 mix on `eval_carga`, with the laptop on AC power, to confirm no regression.
- Not verifiable at home: the real tunnel and the Access application. They need the user's Cloudflare account.
