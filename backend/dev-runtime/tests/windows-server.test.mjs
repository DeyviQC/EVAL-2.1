import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, rmSync, existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

const dir = resolve('deploy/windows');
const read = name => readFileSync(join(dir, name), 'utf8');

test('supervisor gives PHP every variable router.php reads', () => {
  const router = readFileSync(resolve('backend/dev-runtime/router.php'), 'utf8');
  const routerVars = [...new Set([...router.matchAll(/getenv\('([A-Z_]+)'\)/g)].map(m => m[1]))];
  const supervisor = read('eval-supervisor.ps1') + read('EvalServer.psm1');
  for (const name of routerVars) assert.ok(supervisor.includes(name), `${name} is not provided by the supervisor`);
  for (const name of ['EVAL_DB_HOST', 'EVAL_DB_PORT', 'EVAL_DB_NAME', 'EVAL_DB_USER', 'EVAL_DB_PASSWORD', 'EVAL_DB_CA', 'EVAL_VENDOR_DIR']) assert.ok(supervisor.includes(name), name);
});

test('supervisor gives the proxy the variables https-proxy.mjs reads', () => {
  const proxy = readFileSync(resolve('backend/dev-runtime/https-proxy.mjs'), 'utf8');
  const proxyVars = [...new Set([...proxy.matchAll(/process\.env\.([A-Z_]+)/g)].map(m => m[1]))];
  const supervisor = read('eval-supervisor.ps1');
  for (const name of proxyVars) assert.ok(supervisor.includes(name), `${name} is not provided to the proxy`);
});

test('always-on scripts never depend on the Windows-user DPAPI state', () => {
  for (const name of ['eval-supervisor.ps1', 'backup-server.ps1', 'eval-control.ps1', 'install-server.ps1', 'export-eval.ps1', 'import-eval.ps1', 'EvalServer.psm1']) {
    const text = read(name);
    assert.ok(!/ConvertTo-SecureString|ConvertFrom-SecureString|ProtectedData/.test(text), `${name} uses DPAPI`);
  }
  assert.match(read('export-config.ps1'), /ConvertTo-SecureString/, 'export-config is the only DPAPI reader');
});

test('server task runs as SYSTEM at boot with a watchdog and restart policy', () => {
  const install = read('install-server.ps1');
  assert.match(install, /New-ScheduledTaskPrincipal -UserId 'SYSTEM'/);
  assert.match(install, /-AtStartup/);
  assert.match(install, /-RepetitionInterval \(New-TimeSpan -Minutes 5\)/);
  assert.match(install, /-RestartCount 999/);
  assert.match(install, /-MultipleInstances IgnoreNew/);
});

test('daily authentication cleanup uses the configured migration binding without credentials in arguments', () => {
  const install = read('install-server.ps1');
  const cleanup = read('cleanup-auth-server.ps1');
  assert.match(install, /New-ScheduledTaskTrigger -Daily -At '02:30'/);
  assert.match(install, /cleanup-auth-server\.ps1/);
  assert.match(cleanup, /Get-EvalDbEnvironment \$config 'migration'/);
  assert.match(cleanup, /EVAL_UNIT\s*=\s*'Production'/);
  assert.match(cleanup, /cleanup-auth\.php/);
  assert.doesNotMatch(cleanup, /--password=|-p\$|ConvertTo-SecureString|ConvertFrom-SecureString/);
});

test('secrets stay out of command lines', () => {
  const backup = read('backup-server.ps1');
  assert.ok(!/-p\$|--password=/.test(backup), 'mysqldump password must come from a defaults file');
  assert.match(backup, /--defaults-extra-file/);
});

test('certificate helper creates a certificate with the requested names', {skip: spawnSync('php', ['-v']).status !== 0 && 'php not available'}, () => {
  const out = mkdtempSync(join(tmpdir(), 'evalcert-'));
  try {
    const result = spawnSync('php', [join(dir, 'new-certificate.php'), join(out, 'c.pem'), join(out, 'k.pem'), 'IP:127.0.0.1,DNS:localhost,IP:10.10.0.10,DNS:eval.mercedes.internal', '825'], {encoding: 'utf8'});
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(join(out, 'c.pem')) && existsSync(join(out, 'k.pem')));
    const bad = spawnSync('php', [join(dir, 'new-certificate.php'), join(out, 'x.pem'), join(out, 'y.pem'), 'DNS:evil;rm', '825'], {encoding: 'utf8'});
    assert.notEqual(bad.status, 0, 'unsafe SAN must be rejected');
  } finally { rmSync(out, {recursive: true, force: true}); }
});
