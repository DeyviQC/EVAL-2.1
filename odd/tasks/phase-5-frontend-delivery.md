# EVAL Phase 5: frontend for delivery
Branch: claude/fase-5-frontend (from claude/fase-4-mantenible 1b7eb3d). Delivery: feature-branch-chain, local work-unit commits; push/PR only with explicit authorization.
Runner: Playwright (axe), Node frontend tests, PHP server verifiers.

## Specs
- S1: Exit condition: "axe sin errores, prueba con 5 alumnos y 3 docentes reales, y aviso de privacidad aprobado."
- S2: Accessibility gate: axe on sign-in and each role's main screens; fails on serious/critical WCAG 2.1 A/AA violations; runs in CI.
- S3: Sign-in by channel: session reports `channel`; the teacher subdomain shows only password sign-in (observed 2026-11-28: QR and PIN tabs shown there answer 404).
- S4: Privacy notice: reachable from sign-in and account menu, offline, marked as a draft until the school approves it.
- S5: Guided test with 5 students and 3 teachers: script and anonymous results template; run by the school team on a disposable or training database.

## Tasks
- T0 [S1-S5] inline — OpenSpec `frontend-delivery`; approved (c1503c3).
- T1 [S2] inline — axe dependency, spec, fixes, CI step; done (c5e3063, 4142d00), CI proof pending push.
- T2 [S3] inline — channel field and sign-in methods; done.
- T3 [S4] inline — notice text and screen done; final text after the school approves it.
- T4 [S5] inline — session script and template done; results when the school returns them.

## Log
- L1 (2026-11-28): "Yes, draft Phase 5". Finding wording (M1, M4–M9, B4, B6, A11) not recoverable (only the codes survive in the audit plan); scope written from the exit condition and the 2026-11-28 Cloudflare test.
- L2 (2026-11-28): Spec approved: "Approve as is" (axe gate on serious/critical with @axe-core/playwright, channel sign-in, privacy draft, real-user script).
- L3 (2026-11-28): T1 axe gate. @axe-core/playwright 4.14.0 pinned (4.14.1 was 4 days old; axe-core overridden to 4.14.0). RED: every role home failed label-content-name-mismatch (search button, account button, director summary cards); with real eval_carga data, color-contrast on course chips (subject color text 2.34:1), green labels (3.46:1), the pressed course card (global pressed-button rule painted it primary while children kept dark text, 2.54:1) and the primary download link (global link blue on primary, 1.07:1). Fixes kept out of legacy files with pre-existing hook lint errors: new src/accessibility.css loaded last instead of reformatting styles.css/role-workflows.css/vice-principal.css (a contract test reads styles.css literally). GREEN locally: 8 axe screens + 5 smoke, 309 unit tests, gates on phase files. CI: ci-browser-fixture.php (runtime grants, idempotent, verified on a disposable DB) seeds one activity and delivery in the smoke job.
- L4 (2026-11-28): T1 native review (risk, readability, reliability; lineage review-43fdb7bb58f16e95) approved and acknowledged. T2: session responses report channel (school/external) from the existing requiredRole; SessionPanel hides QR and PIN when external. Design correction: the frontend parser used an exact field list, so the field is optional there. RED/GREEN: PHP auth suite (42), frontend tests (312, the render test fails without the component change). Unused imports removed in InstitutionalShell so the touched file passes lint.
- L5 (2026-11-28): T2 native review (risk, reliability; lineage review-c6c4d9c9a9726ffb) approved and acknowledged. T3: docs/privacidad/aviso-de-privacidad.md written from the code (tables, hashed card/PIN/device data, access log without IP or user, 30-minute idle sessions, backups 7 days/4 weeks, Cloudflare only for the teacher host); blanks left for contact and retention. Found: LocalSessionHandler::gc returns 0, so session rows are never purged (a retention decision for the school). Screen bundled offline with a draft banner, linked from the sign-in footer and the sidebar profile menu; a runner test keeps the app text equal to the docs file. Axe passes on the dialog. 3.3 waits for the school's approval.
- L6 (2026-11-28): T4 docs: docs/pruebas/usuarios/guion-prueba-usuarios.md (consent text, 5 student and 5 teacher tasks with the real screen names, observation rules, 5-question questionnaire, never on eval_institucional) and resultados-plantilla.md (anonymous codes E1-E5, D1-D3). Structural check: links resolve, diff --check clean. 4.2 waits for the school team's session.
