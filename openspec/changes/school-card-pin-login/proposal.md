# School card student login

Students already carry the school's own ID card. Its QR holds only the student's school number from the school roster (for example `724` for card `ID: 0724`). The school asked that students sign in by scanning that card, with nothing to type: tablets are kept in a storage room, handed out only for the class that uses them, and the teacher signs every student in with their card.

## Decision and accepted risk (2026-12-04)

The human approved card-only sign-in after being told, with evidence, that the number is printed on the card, sequential (1 to about 1138) and readable by any QR app, so anyone who generates the QR of another number on the school network can sign in as that student. A PIN was offered and declined to keep sign-in simple. The measures below limit and trace that risk; a switch allows turning school cards off at once.

## Requirements

- R1. On the sign-in screen, mode "Tarjeta QR": scanning a school card signs the student in. EVAL random cards (`EVAL1:` codes) keep working.
- R2. A school number is matched without leading zeros (`0724` and `724` are the same card) and only against school cards issued in EVAL for active students. Staff accounts can never sign in with a card.
- R3. School network only: school LAN origins, requests through Cloudflare refused (already true for every student quick login).
- R4. The existing per-device attempt limit on QR sign-in applies, so numbers cannot be tried in bulk.
- R5. Every school-card sign-in is written to the audit log with the student, the card source, the device address and the time.
- R6. Switch: `EVAL_STUDENT_QR_SOURCES` controls which cards are accepted (`school,eval` to enable school cards; removing `school` turns them off at once). Requiring a PIN with the school card is a later change.
- R7. A school card does not close student password login: a student who forgets the card can still sign in with DNI and password. EVAL cards keep closing it (`until_card`).
- R8. Issuing: an operator command reads the roster export (`ID, ALUMNO, GRADO, SECCION, DNI, ESTADO`), matches each row to the student account by DNI, and for the chosen sections records the school card. It supports a dry run, reports rows it could not match, and writes each issue to the audit log. Re-issuing replaces the student's active card.

## Architecture

- No schema change. A school card is a `student_access_cards` row with `source = 'school'` and `token_hash = SHA-256("school:" + number without leading zeros)`. The existing one-active-card-per-student rule and revocation from "Tarjetas QR" apply.
- `SchoolCardQrResolver` registered in `StudentQrResolvers::fromConfiguration()` under `school`.
- `StudentQuickLogin` writes the audit entry on a successful school-card sign-in; the `until_card` check counts only EVAL cards.
- Issuing command in `backend/scripts/`, through the same service, transaction and audit as "Tarjetas QR", with `--issued-by=<vice principal login>`, `--sections=<grade+section,...>` and `--dry-run`.

## Out of scope

Changing the school's cards, a PIN for school cards, and student data outside the matched sections.

## Verification

Unit tests for number normalization and the resolver; feature tests for a school card sign-in, unknown number, revoked card, inactive student, staff refused, Cloudflare refused, audit entry, and password login still open after a school card. Dry run against `eval_dev`; backup of `eval_institucional` before issuing 4.º A; a real sign-in with the card `724` on a tablet.
