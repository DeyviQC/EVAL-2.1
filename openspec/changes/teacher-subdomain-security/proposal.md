# Teacher subdomain security (phase 3)

## Why

The audit phase plan (2026-11-26) sets phase 3, "secure teacher subdomain", with findings A1 and A2 and this exit condition:

> a student who mistypes does not lock out their classroom, and from the Internet only teacher routes answer, behind Cloudflare Access.

The original A1/A2 wording was lost with `HANDOFF-CODEX.md`. On 2026-11-27 the user confirmed this reading:

- **A1: shared login lockout.** Password login allows 5 attempts per 60 s per `first origin | client IP` (`LocalSessionAuthentication.php:94`, thresholds hard-coded in `EvalHttpApplication.php:82`). Behind the Node proxy every client reaches PHP as `127.0.0.1` (`router.php:5`), so five mistyped passwords anywhere in the school lock every password login for the rest of the minute. Successful logins also count toward the limit. Student QR login uses the same shared address, and the PIN fallback has a deliberately school-wide failure bucket (40 per 300 s).
- **A2: teacher access from the Internet.** `EVAL_EXTERNAL_HOSTS` is meant to be the teacher subdomain reached through Cloudflare. Today the Node proxy and IIS both refuse it before PHP because of the Host and forwarded headers. If a request got through, every route would answer for every role. Only QR/PIN student login is refused on that host. Nothing checks Cloudflare Access.

## What changes

1. **Per-account password limits.** Failed password logins are counted per normalized login name. A per-device limit with a higher threshold catches password spraying. Successful logins no longer count toward either limit, and a success clears the account bucket.
2. **Real client address.** The Node proxy sends the TCP peer address in a proxy-owned header, which PHP trusts only together with a valid proxy key. Under IIS, `REMOTE_ADDR` is used as before.
3. **Per-device student quick-login limits.** QR and PIN failures are limited per device. The school-wide PIN bucket is replaced; the existing per-student PIN lock stays.
4. **Wait time.** Every 429 carries `Retry-After`, and the login screen says how long to wait.
5. **External teacher host.** Requests for a host in `EVAL_EXTERNAL_HOSTS` must carry a valid Cloudflare Access token, and only an allowlist of teacher routes answers there. Login on that host is limited to accounts that have the teacher role, and a session created on it is valid only for teacher routes. Every other route answers 404 on that host. The school LAN hosts are unchanged.

## Out of scope

- Creating the Cloudflare tunnel or the Access application. That is the user's account, and it needs the team domain and application AUD as configuration.
- Phase 4 and later work, account recovery, CAPTCHA, and QR attendance.

## Approvals needed

Requirements (this proposal and `specs/`), architecture (`design.md`) and the open decisions listed in `design.md`. There is no new screen; the only UI change is the wait message on the existing login form.
