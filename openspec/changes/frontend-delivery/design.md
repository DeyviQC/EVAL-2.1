# Design: frontend for delivery (phase 5)

## Accessibility gate

- **Tool:** `@axe-core/playwright` (new development dependency, needs approval), run from Playwright on top of the phase 4 smoke setup: same CI database, same HTTPS runtime, same accounts.
- **Spec:** `frontend/tests/e2e/accessibility.spec.ts`. For each screen in the list below it signs in as the right role, waits for the screen, runs axe with the WCAG 2.1 A and AA rule tags, and fails on violations with impact `serious` or `critical`. `moderate` and `minor` are printed but do not fail, so the gate starts strict on what blocks people and can be tightened later.
- **Screens:** sign-in (school network and teacher subdomain variants); home for student, teacher, vice principal and director/admin; one activity seen by a student; one delivery seen by its teacher.
- **CI:** a step in the existing `smoke` job, so it reuses the started runtime instead of a new job.
- **Fixes:** each violation is fixed at its component, with its axe rule id in the commit message. If a fix would change the look of a screen beyond what the rule needs, it is listed for the user instead of being made.

## Sign-in by channel

- `GET /auth/session`, and the session responses of `POST /auth/login` and `POST /auth/logout`, gain one optional field: `channel`, with the value `"school"` or `"external"`. `ExternalTeacherGate::isExternal()` already decides this per request; the response only reports it.
- This adds a field and changes no existing one. Correction found while implementing: the current frontend validates the session response with an exact field list, so a client built before this change rejects the new field until the page reloads. The frontend ships from the same server, so they update together; the new parser accepts `channel` as optional (default `school`), so it keeps working against an older server.
- `SessionShell` reads `channel`. When it is `"external"` it does not pass `onQrLogin` or `onPinLogin` to the sign-in screen, which then shows only the password form. On the school network nothing changes.
- Tests: a backend check that the field is present with the right value for each host, and a frontend test that the external sign-in shows only the password method.

## Privacy notice

- Source text: `docs/privacidad/aviso-de-privacidad.md`, in plain Spanish, built from what EVAL actually stores (checked against the migrations): identity and role; enrollment by grade and section; activities, deliveries, files and grades; access cards and PINs (stored as hashes); session and audit records; where it is stored (the school's server, not the cloud) and for how long; who can see what, by role; and whom to contact.
- In the app: a "Privacidad" link on the sign-in screen and in the account menu opens a screen with the same text, bundled in the frontend so it works without Internet.
- Status: the screen shows "Borrador pendiente de aprobación del colegio" until the user confirms the school's approval. Removing that line is the last task of this phase.
- Retention periods and the contact person are left as marked blanks for the school to fill in; EVAL does not invent them.

## Guided test with real users

- `docs/pruebas/usuarios/guion-prueba-usuarios.md`: the session plan (about 30 minutes per person), consent wording for families and staff, the tasks (student: sign in with a card, open an activity, submit a delivery; teacher: publish an activity, review and grade a delivery, read the classroom report), what to observe (completion, time, help needed, errors), and a five-question questionnaire.
- `docs/pruebas/usuarios/resultados-plantilla.md`: a table by anonymous code (S1 to S5, D1 to D3), with no names or ID numbers.
- The session runs on `eval_carga` or a training copy, never on `eval_institucional`.
- Findings the user brings back become tasks of this phase only when they fit its scope; anything else is listed for later.

## Open decisions

1. Approve `@axe-core/playwright` as a development dependency.
2. Approve failing only on `serious` and `critical` violations at the start.
