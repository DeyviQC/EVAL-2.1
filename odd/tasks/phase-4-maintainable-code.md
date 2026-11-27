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
