# EVAL fall inquiry pilot — approval draft

Status: requested for implementation; the concrete design, low-fidelity prototype, and implementation base below are pending explicit approval. No application change or migration is authorized by this file.

## Requirements

Implement only **«¿Lo más pesado cae primero?»**, for Ciencia y Tecnología in the first year of secondary school. The [Minedu second-edition inquiry sheet](https://repositorio.minedu.gob.pe/handle/20.500.12799/8352), ficha 2, supports the question. Local scheduling remains for the teacher to assign.

- **Assignment:** Given a valid first-year science assignment, when its authorized teacher publishes the fixed practice, the server MUST bind it to that assignment and the approved Library edition. It MUST refuse other courses, sections, roles, and assignments. Do not infer eligibility from editable display labels or client parameters.
- **Prediction:** Given an eligible student, when the server confirms a prediction, it MUST preserve the original, make it recoverable after reload, and permit the next step. Before confirmation, the lab resource MUST NOT be accessible through the lab and the student MUST NOT be able to submit. A prediction alone MUST NOT appear in the review queue or send a submission notification.
- **Evidence and review:** Given a confirmed prediction, when a student records an observation and conclusion, the server MUST include the original prediction in the same logical submission. The teacher MUST be able to review it from Tasks, and the student MUST be able to read their own feedback. Neither a replacement teacher nor another student gains access through this change. Preserve existing historical read rules.
- **Uncertain writes:** Given a save or submission with a lost response, the interface MUST retain text and distinguish an unknown result from confirmed success. Reconciliation and retry MUST NOT change the original prediction or create duplicate deliveries, versions, or notifications.
- **LAN and accessibility:** Given a fresh browser context with Internet blocked and local EVAL reachable, the same activity and submission MUST complete from publication through feedback. Student controls MUST work by keyboard and touch, in tablet portrait and landscape, with equivalent textual evidence and no two-column dependency.

## Design for approval

- Use the current Tasks publication, classrooms, server-side assignment and enrollment checks, academic write transaction and lock order, delivery version, notifications, and assessment services. Add a bounded fixed-lab choice, not another course menu or generic authoring feature.
- Keep a narrow binding between the pilot activity and an authorized Library material ID and exact retained file edition (original or explicit revision). Resolve it through existing material storage verification after checking lab and Library permissions. Permit only the approved PDF plus equivalent text; refuse a missing or withdrawn edition rather than silently serving a different file. Do not expand the upload allowlist or student access to arbitrary historical revisions.
- Persist a private prediction record unique to the activity and student, with the accepted enrollment and server timestamp. Keep it outside the completed-delivery records. Use the existing academic transaction and authorization seam for the first confirmation, concurrent retry, and final submission. Equivalent retries read back the accepted result; conflicting requests do not overwrite it. Keep the general-purpose activity and submission contracts unchanged outside the fixed pilot.
- Record the prediction, observation, and conclusion in the existing final version. Reuse the established delivery identity and grading controls. Keep the fixed pilot's accepted final evidence unchanged on retry rather than treating a retry as an edit. Do not add persistence for general student notes.
- A narrow additive persistence change and lab-specific contract are expected because an ordinary submission immediately creates assessable evidence, and the current public material path does not bind a lab-specific edition to a confirmed prediction. Apply any migration only in isolated, disposable `eval_dev`; no institutional bootstrap, migration, or runtime use. If a verified compatible seam can avoid a schema change without weakening these requirements, prefer it.
- Produce original recordings: equal exterior form and size with different masses, and the same sheet in different forms. Keep height and release controlled; repeat takes and report frame timestamps and resolution. Do not show a worked conclusion in the resource. Do not distribute material or assign the practice to real students until a Mercedes teacher validates the science, safety, legibility, and provenance. Synthetic fixtures are only for tests, never classroom evidence.
- For local development, use a fresh feature worktree based on local `codex/team-main` at `8358b6f07ea2f8dd201509bec361f6d2da8b130a`. Leave the dirty `codex/server-current` checkout and the existing `team-main` worktree untouched by application implementation. Do not merge, publish, deploy, or commit without separate authorization.
- Rollback: stop publishing the pilot and retain existing activities, submissions, and material history. Do not remove real evidence as part of a rollback.

## Low-fidelity prototype for approval

```text
STUDENT · TASKS                       STUDENT · LOCAL EVIDENCE
¿Lo más pesado cae primero?            ← Volver al cuaderno
Mi predicción [                   ]   Masa · secuencias / texto equivalente
[Guardar predicción]                  Forma · secuencias / texto equivalente
[Ver comparaciones] →                 ← Volver al cuaderno

RETURN TO THE SAME NOTEBOOK           TEACHER · TASKS / SUBMISSIONS
Predicción original · solo lectura    Predicción original
Lo que observé [                  ]   Comparación y evidencia
Mi conclusión  [                  ]   Conclusión
[Entregar]                            Retroalimentación […] [Guardar revisión]
```

The resource replaces the notebook viewport rather than sharing it; returning preserves text and restores focus. Make loading, retry, and unavailable evidence distinguishable. Show **«Guardado sin confirmar»** when an acknowledgment is lost; reconcile before proceeding. An accepted prediction survives reload. The teacher sees no additional queue.

## Delivery and proof

1. Confirm the approved base and isolated runner: port, process, disposable `eval_dev`, separate storage, and fictitious accounts. Do not probe institutional services.
2. Add deterministic failing tests first for scope, the prediction gate, edition binding, and retry invariants. Implement one bounded path and run applicable backend, frontend, build, and differential checks for ordinary Tasks.
3. Run one Playwright journey on the same activity and submission through feedback, with a cold context, external Internet blocked, both orientations, keyboard and emulated touch. Capture fictitious data only. Record real-device and teacher checks separately.

Expected size: likely more than 400 authored lines across the narrow backend contract, screens, and tests; the estimate does not expand scope. Exclude the membrane lab, other grades or subjects, unrestricted HTML, tracking, automatic grading, AI at runtime, QR changes, and external synchronization.
