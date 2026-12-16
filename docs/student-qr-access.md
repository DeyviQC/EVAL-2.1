# Student QR access

Students sign in without memorizing a password:

1. **QR card** (`POST /auth/qr-login {"code": "..."}`): EVAL prints one card per student with a random
   256-bit secret (`EVAL1:` + 43 base64url chars). Only its SHA-256 is stored.
2. **DNI + 4-digit PIN** (`POST /auth/pin-login {"dni","pin"}`) when the card is forgotten. The PIN is printed on
   the card. 5 wrong PINs lock that student for 15 minutes; 40 wrong PINs in 5 minutes pause PIN login school-wide.

Both only work from school LAN origins (`EVAL_STUDENT_LOGIN_ORIGINS`; by default every `EVAL_RUNTIME_ORIGIN` except the
`EVAL_EXTERNAL_HOSTS` teacher subdomain). Requests carrying Cloudflare headers are always refused. Staff accounts can
never use them.

## Managing cards

Only the vice principal (all sections) can use **Tarjetas QR**:
print cards for a whole section or only the missing ones, reprint one, or revoke a lost card (QR and PIN stop
working immediately). Codes and PINs are shown once, at print time.

API: `GET /student-access/sections`, `GET /student-access/sections/{id}`,
`POST /student-access/sections/{id}/issue`, `POST /student-access/students/{id}/revoke`. The issue request accepts an optional `{"student_ids":[...]}` object.

## Closing the DNI = password hole

`EVAL_STUDENT_PASSWORD_LOGIN` controls username/password login for students:

- `until_card` (default): a student keeps password login only until an EVAL card or PIN is issued to them, so each
  section migrates when its cards are printed. A school ID card (below) does not close it.
- `off`: no student password login at all (use once every section has cards).
- `on`: legacy behaviour.

## School ID card

The school's own student card has a QR that holds only the roster number (card `ID: 0724` scans as `724`). With
`EVAL_STUDENT_QR_SOURCES=school,eval` a student signs in by scanning it, with nothing to type
(`App\Application\Accounts\StudentAccess\SchoolCardQrResolver`; decision and accepted risk in
`openspec/changes/school-card-pin-login`).

- The number is printed on the card and sequential, so it identifies a student but does not prove who holds the
  card. The usual limits apply (school LAN only, never through Cloudflare, students only, attempts per device), and
  every school-card sign-in is written to `audit-YYYY-MM-DD.log` in `EVAL_LOG_DIR` with the student and the device
  address. Remove `school` from `EVAL_STUDENT_QR_SOURCES` and restart to turn school cards off at once.
- `0724` and `724` are the same card. A card signs in only while the student is enrolled in the active period.
  A school card does not close student password login, so a student who forgets the card still signs in with DNI
  and password.
- Revoking from **Tarjetas QR** retires that number for good: the card may be in someone else's hands.
- Known limit: printing an EVAL card for a student replaces the school card, and that school number cannot be
  registered again (the card table cannot tell a replacement from a lost-card revocation).

Register the cards from the roster export (columns `ID, ALUMNO, GRADO, SECCION, DNI, ESTADO`, saved as CSV with
`,` or `;`). The whole roster is checked first: a number with two DNIs or a DNI with two numbers is rejected.
Each selected row is matched by DNI to an active student whose current EVAL class is the roster's grade and section
(`CUARTO` matches `4.º` or `Cuarto`); a student's previous card stops working, running it again changes nothing,
and each card issued is audited by its internal id (never the number) after the database commits. Name the database
you expect, and try it first with `-DryRun`:

```powershell
.\backend\scripts\manage-dev.ps1 -Command issue-school-cards -RosterCsv C:\EVAL\config\roster.csv -RosterSections "CUARTO:A" -IssuedBy <vice principal login> -ExpectedDatabase eval_institucional -DryRun
```

The JSON summary names the database and lists rejected roster lines: `invalid_number`, `invalid_dni`,
`conflicting_number`, `conflicting_dni`, `student_not_found`, `not_a_student`, `not_enrolled`, `wrong_section`,
`number_in_use` (another student holds it) or `number_revoked`. Errors print only a category and a correlation id
(details in `EVAL_LOG_DIR`). The server must be started with `EVAL_STUDENT_QR_SOURCES` (and `EVAL_LOG_DIR`) in its
environment; `manage-dev.ps1 -Command start` passes both to PHP, and on IIS `eval.env` sets them.

## Deployment

Run `dev-runtime/migrate-all.php` with the server's `EVAL_DB_NAME` (adds migration `2026_11_27_000023` and the runtime grants in
`scripts/student-access-runtime-grants.sql`), rebuild the frontend (`npm install && npm run build`, new
dependencies `qrcode-generator` and `jsqr`), and restart. A fresh `scripts/bootstrap-institucional.php` already includes the migration and grants. Tablets need camera permission for the EVAL site (HTTPS).
