# EVAL Phase 4: maintainable code and CI gates
Branch: claude/fase-4-mantenible (from codex/team-main 9a67d02). Delivery: feature-branch-chain, local work-unit commits; push/PR only with explicit authorization.
Runner: PHPUnit, Node tests, frontend tests/build, new Pint/PHPStan/Prettier/ESLint gates, Playwright.

## Specs
- S1: Exit condition: "Salida: CI con formato, análisis estático, matriz de permisos y Playwright de humo en verde en cada PR."
- S2: Gradual formatting: Pint (PHP) and Prettier (TS/CSS/JSON) checked only on files a PR adds or modifies; `composer format` / `npm run format` locally.
- S3: Static analysis: PHPStan level 5 on backend/app with a baseline; ESLint (recommended + react-hooks, errors only) on changed TS files.
- S4: Permission matrix: one reviewed file of route → allowed roles; CI calls every route as each role and anonymous; fails on mismatch or a route without a row.
- S5: Playwright smoke test in CI: each role signs in and sees its home, a student cannot open a teacher action, sign-out works.
- S6: Module splits after the gates, one file per PR, no behavior change (not part of the exit gate).

## Tasks
- T1 [S2,S3] inline — dev dependencies, formatter and ESLint config, changed-files script.
- T2 [S3] inline — PHPStan level 5 with baseline.
- T3 [S4] inline — permission matrix and verifier.
- T4 [S5] inline — Playwright smoke spec and local CI-equivalent launcher.
- T5 [S1] inline — CI jobs; proof on GitHub needs push authorization.

## Log
- L1 (2026-11-27): "Sí, Fase 4". Finding wording (A9, A10, M2, M3, M11, M12, B2, B5) not recoverable; scope written from the exit condition. Formatting: user asked what formatting means with four contributors; after the explanation chose "gradual".
- L2 (2026-11-27): OpenSpec change `maintainable-code-ci` (40dc262) approved: "Aprobar así" (Pint + PHPStan level 5 with baseline, Prettier + ESLint errors only; GitHub proof by push/PR when authorized).
- L3 (2026-11-27): typescript-eslint does not support TypeScript 7.0.2; user chose oxlint instead of ESLint. Composer reported 14 existing advisories in 6 production packages (laravel/framework, symfony/*); left for a separate decision.
- L4: Commits: 2bef171 + 905091b (gates: Pint, Prettier, oxlint on changed files; Windows line endings; bundled PHP ini), 56858cc (PHPStan level 5, baseline of 58 findings, none a real bug among undefined-variable/class-not-found), 6196673 (Playwright smoke test; 5/5 against eval_carga with Brave via EVAL_BROWSER_EXECUTABLE, RED with a broken label), 26197e5 (CI jobs gates, PHPStan step, smoke), 50c98be (permission matrix by a bounded writer: 113 rows, 84 route patterns covered, 564 checks, 0 mismatches, 0 retained writes on a disposable eval_disposable_test; RED when a student is wrongly allowed). Matrix corrections after the first run: supervision reply is recipient-teacher only; resource-week history is readable by the enrolled student as the code does today (reported to the user).
- L5: Pre-existing, outside this phase: on a fresh disposable database seven verify-all-backend suites fail identically on base team-main and on this branch (users, assessments, activities, material_maintenance, observations, file_replacement, bimesters); CI fixtures use a period ending 2026-12-31. Pending: independent verifier (item 5, CI), proof on GitHub (needs push authorization), module splits.
- L6 (2026-11-28): Independent verifier found two blockers (base fallback after force-push, hard-coded CI period year); fixed in d8fc6a6, recheck passed. Native review (4 lenses, lineage review-f42d8afa04b1d842) approved and acknowledged; authority burned. Remaining: GitHub proof S1 (needs push/PR authorization), module splits S6.
- L7 (2026-11-28): Pushed team-main fast-forward (8e326cd..9a67d02) and opened PR DeyviQC/EVAL-2.1#20 to codex/team-main (user: "Yes, push team-main"). First CI run: backend job failed on the seven pre-existing suites. Causes: race workers used a missing php.ini and the Windows-only NUL device (69f9610); the bimester lock check assumed any leftover delivery was in bimester 1 (c9a89ae); CI granted the runtime account table-wide DML instead of the production column-level grants, now shared in backend/scripts/runtime-grants.php (8f232dc, grant list identical to the bootstrap). Local disposable run with production grants: 13 suites, 1389 checks, all passed; gates green.
- L8 (2026-11-28): Gates job failed once more on CI only: pint needed a second pass on dense files and the local check trusted a shared pint cache (fixed in 710c633 with a private cache per run and two fix passes, test-first; 1b7eb3d applies the pass). Run on 1b7eb3d: all four jobs green on PR DeyviQC/EVAL-2.1#20, so S1 is met. Remaining: S6 module splits after merge.
