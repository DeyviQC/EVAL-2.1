import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Static coverage check of the permission matrix; needs PHP (EVAL_PHP or php on PATH), no database.
const backend = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const verifier = join(backend, 'dev-runtime/verify-permission-matrix-server.php');
const php = process.env.EVAL_PHP || 'php';
const probe = spawnSync(php, ['-v'], { encoding: 'utf8' });
const skip = probe.error || probe.status !== 0 ? 'PHP is not available (set EVAL_PHP)' : false;

function coverage(env = {}) {
  const result = spawnSync(php, [verifier, '--coverage-only'], { cwd: backend, encoding: 'utf8', env: { ...process.env, ...env } });
  return { status: result.status, report: JSON.parse(result.stdout.trim()), stderr: result.stderr };
}

test('every route pattern has a matrix row', { skip }, () => {
  const { status, report } = coverage();
  assert.equal(status, 0);
  assert.deepEqual(report.uncovered, []);
  assert.ok(report.checks > 0);
});

test('a route without a row fails and is listed', { skip }, () => {
  const scratch = mkdtempSync(join(tmpdir(), 'eval-permission-matrix-'));
  try {
    const reduced = join(scratch, 'matrix.php');
    const source = join(backend, 'tests/permissions/matrix.php').replaceAll('\\', '/');
    writeFileSync(reduced, `<?php $m = require '${source}';\n`
      + `$m['rows'] = array_values(array_filter($m['rows'], fn($r) => !str_starts_with($r['path'], '/supervision/observations/')));\n`
      + 'return $m;\n');
    const { status, report, stderr } = coverage({ EVAL_PERMISSION_MATRIX: reduced });
    assert.equal(status, 2);
    assert.ok(report.uncovered.some((item) => item.pattern === '#^/supervision/observations/([1-9][0-9]*)$#'));
    assert.match(stderr, /Route without a matrix row: #\^\/supervision\/observations\//);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
