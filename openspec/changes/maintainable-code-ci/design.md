# Design: maintainable code and CI gates

## New development dependencies (need approval)

All are development-only. Nothing changes in production or in the school runtime.

| Tool | Package | Purpose |
| --- | --- | --- |
| Laravel Pint | `laravel/pint` (composer, dev) | PHP formatting, `laravel` preset |
| PHPStan | `phpstan/phpstan` (composer, dev) | PHP static analysis, level 5 plus a baseline |
| Prettier | `prettier` (npm, dev) | TypeScript, TSX, CSS and JSON formatting |
| ESLint | `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks` (npm, dev) | TypeScript lint, recommended rules plus `react-hooks` |

Exact versions are pinned in `composer.lock` and `package-lock.json` when they are installed.

## Gradual gates

- `scripts/ci/changed-files.mjs` lists the files a pull request adds or modifies: `git diff --name-only --diff-filter=ACMR <base>...HEAD`. On a push to `main` it lists the files of that push.
- `format` CI job:
  - `pint --test` on the changed PHP files;
  - `prettier --check` on the changed `frontend/` files;
  - `eslint` on the changed `.ts` and `.tsx` files.
- Local commands: `composer format` and `npm run format` fix the changed files, and `npm run lint` lints them.
- PHPStan runs on all of `backend/app`, because the baseline freezes today's findings. A finding that is not in the baseline fails. The baseline only shrinks over time.
- Generated, vendored and fixture files are excluded: `vendor/`, `node_modules/`, `dist/`, `.test-build/` and the migrations' frozen history.

## Permission matrix

- `backend/tests/permissions/matrix.php` returns rows of `[method, path pattern, allowed roles]`, grouped by area: auth, account, catalog, enrollments, assignments, materials, education, supervision, reports, users, student access, audit, notifications.
- `backend/dev-runtime/verify-permissions.php` runs in the CI backend job after `ci-prepare.php`:
  - it creates one active actor per role, plus one teaching assignment and one enrollment that tie the teacher and the student to a section;
  - it calls each route through `EvalHttpApplication`, as each role and as an anonymous visitor.
- "Allowed" means anything except 401, 403 and 404 for an authenticated route; for example, a 422 for an empty body is still allowed. "Denied" means 401, 403 or 404.
- Any difference from the file fails CI. The output lists every mismatch as role, method and path.
- A new route without a row in the matrix also fails, so every route needs an explicit decision.

## Browser smoke test

- A `smoke` CI job:
  - prepares the CI database like the backend job;
  - starts `router.php` workers and `https-proxy.mjs` with a per-run certificate, passing its SPKI pin to Playwright as `playwright.config.ts` already expects;
  - runs `frontend/tests/e2e/smoke.spec.ts`.
- The test signs in as each role with the CI fixture accounts and checks:
  - each role's home renders;
  - the student cannot see or open a teacher action;
  - sign-out works.
- The existing `academic-foundation.spec.ts` stays as it is.

## Modules (after the gates)

- Split one file per pull request, each passing every gate, with no behavior change; the contract tests and the smoke test prove it.
- Frontend order: `ReportWorkspace.tsx` (56 KB), `WeeksPanel.tsx` (48 KB), `AccountWorkspace.tsx`, `BulkImportWorkspace.tsx`, `ActivityWorkspace.tsx`.
- Then the long single-line PHP files, as each one is touched.

## Open decisions (recommended default in bold)

1. Tools: **Pint + PHPStan level 5 with a baseline, Prettier + ESLint**, or other tools or levels.
2. ESLint severity: **errors only for the recommended rules and `react-hooks`**; stylistic rules are left to Prettier.
3. Proof on GitHub: **push the branch and open one pull request to see CI green** (needs your authorization), or verify locally only.

## Verification

- Every gate is run locally on a branch where a known violation must fail it (RED) and pass once fixed (GREEN):
  - an unformatted changed file;
  - a new PHPStan error;
  - a matrix row changed so that it no longer matches;
  - a smoke step that fails.
- After the gates: the full contract, Unit and backend verification suites, and the phase 2 load mix on `eval_carga` (AC power) to confirm the module splits change nothing.
