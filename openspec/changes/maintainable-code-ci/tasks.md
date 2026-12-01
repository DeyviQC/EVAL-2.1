# Tasks: maintainable code and CI gates

Gate: requirements, design, the new development dependencies and the open decisions in `design.md` must be approved before task 1.1.

## 1. Gates

- [ ] 1.1 Install the approved dev dependencies; add the Pint, Prettier and ESLint configuration and `scripts/ci/changed-files.mjs`; add `composer format`, `npm run format` and `npm run lint`. Show RED on a deliberately unformatted file, then GREEN.
- [ ] 1.2 PHPStan level 5 over `backend/app` with a generated baseline. Show RED on a new error, then GREEN.
- [ ] 1.3 Permission matrix file and `verify-permissions.php`. Show RED on a deliberately wrong row, then GREEN against the CI-equivalent database.
- [ ] 1.4 Playwright `smoke.spec.ts` and a local CI-equivalent launcher. Show RED on a broken step, then GREEN.
- [ ] 1.5 Add the `format`, `analysis`, `permissions` and `smoke` jobs to `.github/workflows/ci.yml`.

## 2. Proof on GitHub (needs authorization)

- [ ] 2.1 Push the branch and open one pull request; record each job's result.

## 3. Modules

- [ ] 3.1 Split `ReportWorkspace.tsx`, then the other large workspaces, one pull request each, with no behavior change.
- [ ] 3.2 Reformat long single-line PHP files as they are touched.

## 4. Exit check

- [ ] 4.1 All gates green on a pull request; record anything that only GitHub could verify.
