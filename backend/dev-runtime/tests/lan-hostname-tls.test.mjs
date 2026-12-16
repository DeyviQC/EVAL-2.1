import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve, join} from 'node:path';
import {tmpdir} from 'node:os';

const script = resolve('backend/scripts/manage-dev.ps1');
const source = readFileSync(script, 'utf8');

test('LAN host name and trusted certificate reach the origin, the host allowlist and the proxy', () => {
  assert.match(source, /\[string\]\$LanHostName/);
  assert.match(source, /\[string\]\$TlsCertificatePath/);
  assert.match(source, /\[string\]\$TlsKeyPath/);
  assert.match(source, /EVAL_RUNTIME_ORIGIN\+=",https:\/\/\$\{LanHostName\}:8443"/);
  assert.match(source, /EVAL_ALLOWED_HOSTS="127\.0\.0\.1,localhost,\$actualLanIp"\s*\r?\n\s*if\(\$LanHostName\)\{\$proxyEnv\.EVAL_ALLOWED_HOSTS\+=",\$LanHostName"\}/);
  assert.match(source, /\$proxyCertificate=if\(\$TlsCertificatePath\)\{\$TlsCertificatePath\}else\{Join-Path \$devRoot 'cert\.pem'\}/);
  assert.match(source, /\$proxyKey=if\(\$TlsKeyPath\)\{\$TlsKeyPath\}else\{Join-Path \$devRoot 'key\.pem'\}/);
  assert.match(source, /"'\+\$proxyCertificate\+'" "'\+\$proxyKey\+'"'/);
});

test('invalid LAN host name options are refused before anything starts', { skip: process.platform !== 'win32' }, () => {
  const scratch = mkdtempSync(join(tmpdir(), 'eval-lan-tls-'));
  try {
    const cert = join(scratch, 'cert.pem');
    const key = join(scratch, 'key.pem');
    writeFileSync(cert, 'x');
    writeFileSync(key, 'x');
    const cases = [
      [['-LanHostName', 'aula.example.org', '-TlsCertificatePath', cert, '-TlsKeyPath', key], 'requires Tablet or LanIp'],
      [['-Tablet', '-LanHostName', 'aula.example.org'], 'must be given together'],
      [['-Tablet', '-TlsCertificatePath', cert, '-TlsKeyPath', key], 'must be given together'],
      [['-Tablet', '-LanHostName', 'Not A Host', '-TlsCertificatePath', cert, '-TlsKeyPath', key], 'lowercase DNS name'],
      [['-Tablet', '-LanHostName', 'aula.example.org', '-TlsCertificatePath', 'relative.pem', '-TlsKeyPath', key], 'absolute existing'],
      [['-Command', 'status', '-LanHostName', 'aula.example.org', '-TlsCertificatePath', cert, '-TlsKeyPath', key], 'only with start'],
    ];
    for (const [args, message] of cases) {
      const fullArgs = args.includes('-Command') ? args : ['-Command', 'start', ...args];
      const run = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...fullArgs], { encoding: 'utf8' });
      assert.notEqual(run.status, 0, `expected refusal for ${args.join(' ')}`);
      assert.match(run.stderr + run.stdout, new RegExp(message), `unexpected message for ${args.join(' ')}`);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
