import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const manageDev = readFileSync(resolve('backend/scripts/manage-dev.ps1'), 'utf8');

test('student sign-in sources and the log directory reach the PHP workers', () => {
  assert.match(manageDev, /foreach\(\$name in @\('EVAL_STUDENT_QR_SOURCES','EVAL_STUDENT_PASSWORD_LOGIN','EVAL_LOG_DIR'\)\)\{\$value=\[Environment\]::GetEnvironmentVariable\(\$name\);if\(\$value\)\{\$environment\[\$name\]=\$value\}\}/);
});

test('issue-school-cards runs the roster command as the runtime role with its inputs', () => {
  assert.match(manageDev, /'seed-school-sample','issue-school-cards','verify'/);
  assert.match(manageDev, /\[string\]\$RosterCsv,\s*\r?\n\s*\[string\]\$RosterSections,\s*\r?\n\s*\[string\]\$IssuedBy,\s*\r?\n\s*\[string\]\$ExpectedDatabase,\s*\r?\n\s*\[switch\]\$DryRun/);
  assert.match(manageDev, /\$cardsEnv=\(Db-Environment 'runtime'\)\+@\{EVAL_ROSTER_CSV=\[IO\.Path\]::GetFullPath\(\$RosterCsv\);EVAL_ROSTER_SECTIONS=\$RosterSections;EVAL_ROSTER_ISSUED_BY=\$IssuedBy;EVAL_ROSTER_EXPECTED_DATABASE=\$ExpectedDatabase;EVAL_ROSTER_DRY_RUN=/);
  assert.match(manageDev, /backend\\dev-runtime\\issue-school-cards\.php/);
  const script = readFileSync(resolve('backend/dev-runtime/issue-school-cards.php'), 'utf8');
  assert.match(script, /getenv\('EVAL_DB_ROLE'\) !== 'runtime'/);
  assert.match(script, /SchoolRoster::parse/);
  assert.match(script, /issueSchoolCards\(\$actor, \$roster\['rows'\], \$dryRun\)/);
});

test('issue-school-cards refuses a database other than the one the operator named and never prints raw errors', () => {
  const script = readFileSync(resolve('backend/dev-runtime/issue-school-cards.php'), 'utf8');
  assert.match(script, /\$expected !== \$db->getDatabaseName\(\)/);
  assert.match(script, /'database' => \$db->getDatabaseName\(\)/);
  assert.doesNotMatch(script, /getMessage\(\)/);
});
