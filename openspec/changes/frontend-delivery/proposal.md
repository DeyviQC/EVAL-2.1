# Frontend for delivery (phase 5)

## Why

The audit phase plan (2026-11-26) sets phase 5, "frontend for delivery", with findings M1, M4 to M9, B4, B6 and A11, and this exit condition:

> axe sin errores, prueba con 5 alumnos y 3 docentes reales, y aviso de privacidad aprobado.

The wording of the individual findings was lost with `HANDOFF-CODEX.md`, as in phase 4, so this change is written from the exit condition and from what the repository and the 2026-11-28 tests show today:

- **Accessibility:** nothing checks it. No axe or similar check runs locally or in CI, so the number of violations per screen is unknown.
- **Teacher subdomain login:** on `docentes.<domain>` the sign-in screen still offers "Tarjeta QR" and "DNI y PIN". Both routes answer 404 there, so a teacher who picks them sees an error that explains nothing. This was observed in the real Cloudflare test on 2026-11-28.
- **Privacy notice:** EVAL stores data about minors (names, enrollment, deliveries, grades, access cards), and no screen or document tells students, families or staff what is stored, why, for how long, and whom to ask.
- **Real users:** EVAL has never been tried by real students and teachers in a guided session, so nobody has measured whether they can finish the core tasks without help.

## What changes

1. **Accessibility gate.** A Playwright check runs axe on each role's main screens (sign-in; home for student, teacher, vice principal and director/admin; one activity and one delivery screen) and fails on any violation with impact `serious` or `critical`. It runs in CI next to the smoke test. Every violation it finds today is fixed in this phase.
2. **Sign-in by channel.** The session response states whether the request came through the teacher subdomain, and the sign-in screen shows only the methods that work there: password on the subdomain; password, QR card and ID plus PIN on the school network.
3. **Privacy notice.** A short notice in plain Spanish, reachable from the sign-in screen and from the account menu, plus its source text in `docs/`. The text is a draft for the school's approval: EVAL does not publish it as final until the user confirms that approval.
4. **Guided test with real users.** A script for a session with 5 students and 3 teachers: tasks, what to observe, a short questionnaire, and a results template that holds no personal data. The session itself is run by the school team; this phase prepares it and records the results the user brings back.

## Out of scope

- Legal advice. The notice is a draft based on what EVAL stores, for the school to review under Peruvian personal data law (Ley 29733); it is not a legal opinion.
- Redesigns, new features, module splits (phase 4, S6), and the operator manual (phase 6).
- Contrast or layout changes beyond what the axe violations require.

## Approvals needed

- Requirements (this proposal and `specs/`) and design (`design.md`).
- The new development dependency `@axe-core/playwright`.
- The privacy notice text, by the school, before it is shown as final.
- The real-user session, run and reported by the school team.
