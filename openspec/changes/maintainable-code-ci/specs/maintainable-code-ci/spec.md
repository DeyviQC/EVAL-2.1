# Maintainable Code and CI Gates

## ADDED Requirements

### Requirement: Gradual formatting gate
CI SHALL check formatting (Laravel Pint for PHP; Prettier for TypeScript, CSS and JSON) only in the files a pull request adds or modifies, and SHALL fail when any of them is not formatted. Files the pull request does not touch SHALL NOT be checked.

#### Scenario: Unformatted change
- WHEN a pull request modifies a PHP or TypeScript file without formatting it
- THEN the format job fails and names the file
- AND running `composer format` or `npm run format` locally fixes it.

#### Scenario: Untouched legacy file
- WHEN a pull request does not modify an existing unformatted file
- THEN that file does not fail the gate.

### Requirement: Static analysis gate
CI SHALL run PHPStan (level 5) over `backend/app` against a committed baseline and SHALL fail on any finding that is not in the baseline. CI SHALL run ESLint (recommended rules and `react-hooks`) on the changed TypeScript files and SHALL fail on errors.

#### Scenario: New analysis error
- WHEN a change introduces a PHPStan error that is not in the baseline, or an ESLint error in a changed file
- THEN CI fails and names the file and line.

### Requirement: Permission matrix
EVAL SHALL keep one reviewed matrix of which roles may use each route. CI SHALL call every route as director/admin, vice principal, teacher, student and an anonymous visitor against the disposable CI database, and SHALL fail on any difference from the matrix, or on any route that has no row in it.

#### Scenario: A route opens to the wrong role
- WHEN a change lets a student reach a teacher-only route
- THEN the permission job fails, listing role, method and path.

#### Scenario: A new route without a decision
- WHEN a change adds a route that has no row in the matrix
- THEN CI fails until the matrix states which roles may use it.

### Requirement: Browser smoke test in CI
CI SHALL start the local HTTPS runtime on the CI database and run a Playwright smoke test where each role signs in and sees its own home, a student cannot open a teacher action, and sign-out works.

#### Scenario: Broken sign-in
- WHEN a change breaks the login screen or a role's home
- THEN the smoke job fails.

### Requirement: No behavior change from module splits
Splitting large files into modules SHALL NOT change behavior. Each split SHALL pass every gate and the existing contract tests.
