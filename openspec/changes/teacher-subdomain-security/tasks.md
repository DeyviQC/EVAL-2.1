# Tasks: teacher subdomain security

Gate: requirements, design and the open decisions in `design.md` must be approved before task 1.1.

## 1. A1: login limits

- [ ] 1.1 Proxy sets `x-eval-client-ip` from the socket peer; `router.php` maps it into `REMOTE_ADDR` after the proxy key check. Node and PHP tests first.
- [ ] 1.2 Password login: account and device failure buckets, success clears the account bucket, `Retry-After`. Auth feature tests first (student A does not block student B).
- [ ] 1.3 Student quick login: per-device PIN bucket replaces `student-pin|school`; `Retry-After` on QR/PIN 429. Feature tests first.
- [ ] 1.4 `session.ts` shows the wait from `Retry-After`. Frontend contract test first.

## 2. A2: external teacher host

- [ ] 2.1 Access token verifier (RS256 with `openssl_verify`, JWKS cache, claims, leeway). Unit tests with a local RSA key, no network.
- [ ] 2.2 External host gate in `EvalHttpApplication`: token check before routing, teacher allowlist, 404 elsewhere, teacher-only login. Tests first.
- [ ] 2.3 Front ends: proxy and `public/index.php` accept the exact external host, drop Cloudflare forwarding headers only for it, pass the Access token and `Cf-Connecting-IP`. LAN hosts unchanged. Tests first.
- [ ] 2.4 Configuration and docs: `EVAL_ACCESS_TEAM_DOMAIN` and `EVAL_ACCESS_AUD` in `eval.env.example`, the supervisor and `manage-dev.ps1`; an operator guide for the tunnel and the Access application.

## 3. Exit check

- [ ] 3.1 Full Unit, auth, Node and frontend suites; phase 2 load mix on `eval_carga` (AC power) without regression.
- [ ] 3.2 Record what needs the user's Cloudflare account and the school network: real tunnel, Access policy, a teacher from outside the school.
