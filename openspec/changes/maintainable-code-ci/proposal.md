# Maintainable code and CI gates (phase 4)

## Why

The audit phase plan (2026-11-26) sets phase 4, "maintainable code", with findings A9, A10, M2, M3, M11, M12, B2 and B5, the instruction "first automatic formatting, then modules", and this exit condition:

> CI con formato, análisis estático, matriz de permisos y Playwright de humo en verde en cada PR.

The wording of the individual findings was lost with `HANDOFF-CODEX.md`, so this change is written from the exit condition and from the repository as it is today:

- **Formatting:** there is no formatter. More than 100 lines in `backend/app` are longer than 300 characters, and the style differs by author.
- **Static analysis:** only `tsc` runs. There is no PHP static analysis and no TypeScript lint.
- **Permissions:** role boundaries are checked inside each service. No single test states which role may use which route, so a regression in one service can open a route to the wrong role without any test failing.
- **Browser smoke test:** `frontend/tests/e2e/academic-foundation.spec.ts` exists, but CI never runs it.
- **Modules:** five frontend files are between 27 and 56 KB, and several PHP files are written as long single lines.

Four people push changes to EVAL. On 2026-11-27 the user chose **gradual** formatting: CI checks formatting only in the files a pull request changes, so open branches never conflict with a repository-wide reformat.

## What changes

1. **Formatting, gradual.** Laravel Pint (PHP) and Prettier (TypeScript, CSS, JSON). CI checks only the files the pull request adds or modifies, and `composer format` / `npm run format` format them locally.
2. **Static analysis.**
   - PHPStan over `backend/app`, at level 5, with a baseline that freezes today's findings so that new code must be clean.
   - ESLint with `typescript-eslint` and `react-hooks`, on the changed files only, like formatting.
3. **Permission matrix.** One human-readable file states, for each route group, which roles are allowed. CI calls every route as each role (director/admin, vice principal, teacher, student, anonymous) against the disposable CI database, and fails on any difference from the file.
4. **Browser smoke test in CI.** CI starts the local HTTPS runtime on the CI database and runs a Playwright smoke test: each role signs in, sees its own home, and a student cannot open a teacher route.
5. **Modules, after the gates are green.** Split the five largest frontend workspaces and the long single-line PHP files into smaller units, one file per pull request, each passing the new gates. This step is not part of the exit condition.

## Out of scope

Behavior changes, new features, reformatting files nobody touches, and phase 5 (frontend for delivery).

## Approvals needed

- Requirements (this proposal and `specs/`) and design (`design.md`).
- The new development dependencies listed in `design.md`.
- Proof of "green on every PR" needs a pull request on GitHub, so that step needs authorization to push.
