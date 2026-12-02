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

- `until_card` (default): a student keeps password login only until a card or PIN is issued to them, so each
  section migrates when its cards are printed.
- `off`: no student password login at all (use once every section has cards).
- `on`: legacy behaviour.

## Using the school's own QR later

What a QR means is decided by `App\Application\Accounts\StudentAccess\StudentQrResolver`. To accept the school's
existing student QR, implement that interface (map the scanned text to a student id), register it in
`StudentQrResolvers::fromConfiguration()` and set `EVAL_STUDENT_QR_SOURCES=school,eval` (both work during the
transition) or `school`. If the school QR only contains public data (DNI, name, student code) it is as guessable
as the DNI; in that case keep EVAL's cards or combine the school QR with the PIN.

## Deployment

Run `dev-runtime/migrate-all.php` with the server's `EVAL_DB_NAME` (adds migration `2026_11_27_000023` and the runtime grants in
`scripts/student-access-runtime-grants.sql`), rebuild the frontend (`npm install && npm run build`, new
dependencies `qrcode-generator` and `jsqr`), and restart. A fresh `scripts/bootstrap-institucional.php` already includes the migration and grants. Tablets need camera permission for the EVAL site (HTTPS).
