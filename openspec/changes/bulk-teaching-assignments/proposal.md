# Bulk teaching assignments

## Outcome

Allow an authorized vice principal to preview and apply a reviewed CSV of teaching assignments for the active academic period. The first institutional batch has 218 candidates starting on 2026-11-23. The source report, identities, and operational CSV must remain outside version control.

## Proposed workflow

1. Preview `USUARIO,AREA,GRADO,SECCION,INICIO`. Resolve each row to a unique active teacher, area, grade, and section in the selected active period. Make no academic writes during preview.
2. Show rows that are ready, already active, already planned, conflicting, or invalid. Never resolve competing teachers automatically or replace an existing assignment. Existing rows outside the input remain unchanged.
3. After confirmation, revalidate against current state and use `TeachingAssignmentCommands` to create and activate eligible rows with the authenticated actor. Do not use direct SQL writes. If creation succeeds but activation fails, report the resulting planned state and its assignment ID; do not create another record on retry. Stop on an unknown outcome and require reconciliation before retrying.
4. Report verified persisted outcomes per row and summarize counts. Do not include credentials or learner data.

## Acceptance before institutional execution

- Approve the workflow and preview prototype before implementation.
- In isolated test data, prove preview makes no writes, repeat runs do not duplicate assignments, overlaps are skipped, unauthorized actors cannot apply, and changes between preview and apply are rechecked.
- Verify the approved batch does not modify the first seven teachers' assignments and excludes the 51 rows held for review. Do not execute against the institutional database from a development test.
