# Phase 2: authentication table cleanup

`backend/scripts/cleanup-auth.php` removes session rows whose `last_activity` and login-limit
rows whose `window_started` are older than seven days. It uses batches of at most 1,000 rows.
The normal request-time session garbage collector remains disabled; this maintenance must not
run under the application's runtime database account.

`deploy/windows/install-server.ps1` registers `EVAL Auth Cleanup` daily at 02:30 under SYSTEM,
with the selected `eval.env` migration account. Installation and a real scheduled run are
**deferred until the school server's maintenance window**. The task must not be installed
from a home-only test.

For a manual run on the installed server, use
`deploy/windows/cleanup-auth-server.ps1 -ConfigPath <approved-eval.env-path>`; inspect
`maintenance.log` under the configured EVAL log directory for counts or failures. Do not
paste the config contents or database passwords into a shell command or a report.

Home verification uses only a local disposable `eval_carga` database and
`backend/tests/Feature/Authentication/AuthCleanupTest.php`. Credentials are stored outside
the repository in a restricted local config; no institutional data is deleted for tests.
