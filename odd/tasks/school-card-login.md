# School card login
Objective: students sign in by scanning the school's own ID card (QR = roster number). Branch `feat/school-card-pin-login` from `fb3fc18`. Delivery: single PR. Tests: PHPUnit Unit/Feature, `npm --prefix frontend test`.

## Specs
- S1. "los qr que van a utilizar los estudiantes son asi , quiero actulizar los qr cada estudiante ya tiene su propio qr que es el numero de id de la lista de exel" — the card QR holds the roster number (decoded card: `724` for `ID: 0724`).
- S2. "y luego probar con este qr que tengo que un estudiante pueda entrar a su cuenta" — real sign-in with card 724 after deploy.
- S3. "sí, implementa solo el carnet con esas medidas" — card only, no PIN, with: school network only; per-device attempt limit; audit entry per card sign-in (device, time); switch to turn school cards off; student accounts only.
- S4. School cards do not close DNI/password login (fallback for a forgotten card). Assumption from the session: "hoy en la prueba varios estudiantes ni recordaban su dni".
- S5. Issuing from the roster export (`ID, ALUMNO, GRADO, SECCION, DNI, ESTADO`) matched by DNI, per section, with dry run, unmatched report and audit.

## Tasks
- T1 (S1, S3, S4) resolver + switch + login audit + until_card counts EVAL cards only — inline — done locally (RED 10/10 then GREEN: auth suite 53 OK on eval_auth_test, Unit 116 OK)
- T2 (S5) issuing command — inline — done locally (manage-dev `issue-school-cards`, static tests 2/2); roster CSV at C:\EVAL\config\roster (CUARTO:A = 29 rows)
- T3 (S2) backup, issue 4.º A, real sign-in with card 724 — inline — pending

## Log
- L1 (2026-12-04): "los qr que van a utilizar los estudiantes son asi , quiero actulizar los qr cada estudiante ya tiene su propio qr que es el numero de id de la lista de exel , por eso quiero actulizarlo ayudame , y luego probar con este qr que tengo que un estudiante pueda entrar a su cuenta"
- L2 (2026-12-04): user chose card + PIN, then a default PIN 1234, then card only: "sí, implementa solo el carnet con esas medidas ademas te cuento que ... los alumnos no tiene acceso a las tablet cada rato ... la profesora hace entrar a todos con sus carnet". Risk (number printed, sequential, any QR app) explained with evidence and accepted. Proposal: openspec/changes/school-card-pin-login/proposal.md.
- L3: findings while building — runtime DB user may only revoke cards (column grants), so a revoked school number cannot be re-issued (`number_revoked`); re-running is idempotent. manage-dev cleared PHP env, so EVAL_STUDENT_QR_SOURCES / EVAL_LOG_DIR never reached the server: now passed through. A vendor junction to team-main made PHPUnit load team-main code; replaced by a real copy (earlier PR #28 local PHPUnit claims had run team-main code; CI had run the right code). Pint not available locally (dev dependency): CI checks it.
- L4: Codex adversarial review (needs-attention, 8 findings). Fixed with RED→GREEN tests: whole-roster number/DNI conflicts; roster class checked against the current EVAL enrollment (`wrong_section`); IIS forwards EVAL_STUDENT_* settings; `-ExpectedDatabase` required and database printed; sign-in requires an active enrollment; issue audit written after commit with the card row id (no number); CLI prints only category + correlation id. Documented, not fixed: an EVAL print retires the school number (needs a migration to tell replacement from revocation). Results: auth suite 56 OK, Unit 118 OK, static 3/3 + lan-hostname 2/2. Diff: 18 files, +782/−15 (single PR; tests are about half).
