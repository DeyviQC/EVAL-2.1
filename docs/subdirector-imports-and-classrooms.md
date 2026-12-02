# Subdirector imports and classroom selection

This change preserves the current main frontend and adds the Subdirector workflows for student enrollment, teacher assignments, calendar planning, and roster imports.

## Deployment

Apply the repository migrations, including `2026_12_01_000024_create_student_import_drafts.php`. Grant the application runtime SELECT, INSERT and UPDATE on `student_import_drafts`; no DELETE is required. The owned local development runtime can apply this addition with `backend/dev-runtime/import-pending-maintenance.php` under its migration binding. Do not reseed or reset an existing database.

Student import previews persist only roster columns, not credential-export passwords. Pending drafts belong to their creating Subdirector and retain the academic period. Older imports that were never persisted require selecting the original file once. Concurrent draft edits reject stale versions.

Existing student accounts are reused only after exact username, name, role and active-status checks. Enrollment lookup verifies the period and classroom. A different active classroom is reported for manual review rather than transferred automatically. Unknown write outcomes stop processing. Imports still perform bounded concurrent row operations, not a single atomic batch.

Teacher credential CSV imports recognize institutional preambles and ignore exported passwords. Creating teacher accounts does not assign courses automatically.

## Interface

In teacher assignments, checking a course expands its classroom grid directly below it. Individual sections, an entire grade or all available classrooms can be selected. Unchecking the course removes its pending choices. Only the final assignment action asks for confirmation.

Pending student documents can be corrected as DNI or CE before import. This does not change an existing account's login or document. CE students use the username/password login; DNI-only quick access is unchanged.

## Verification

- Frontend typecheck and production build passed.
- 341 frontend tests and 113 backend unit tests (343 assertions) passed.
- Live local storage verification covered reload, version conflicts, CE persistence and rejection of password columns, inside a rolled-back transaction.
- Browser checks covered pending-draft recovery and document correction without importing accounts.
- Desktop and mobile classroom expansion checks used intercepted read-only catalog fixtures because the local course catalog was empty. No academic records were written by those checks.

No local credentials, uploaded rosters or database backups belong in this change.
