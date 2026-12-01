import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('institutional preflight identifies its database and Ethernet without starting EVAL', {
  skip: process.env.EVAL_TEST_INSTITUTIONAL_PREFLIGHT !== '1',
}, () => {
  const result = spawnSync('powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    'iniciar-eval-institucional.ps1', '-CheckOnly',
  ], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Database: eval_institucional/);
  assert.match(result.stdout, /Ethernet URL: https:\/\/\d+\.\d+\.\d+\.\d+:8443/);
  assert.match(result.stdout, /No services changed/);
});

test('institutional preflight refuses a prepared test database', () => {
  const root = mkdtempSync(join(tmpdir(), 'eval-institutional-'));
  try {
    const source = join(root, 'mercedeseval');
    const target = join(root, 'mercedeseval-worktrees', 'team-main');
    mkdirSync(source);
    mkdirSync(join(target, 'backend', 'scripts'), { recursive: true });
    mkdirSync(join(target, '.local', 'eval-dev'), { recursive: true });
    copyFileSync('iniciar-eval-institucional.ps1', join(source, 'iniciar-eval-institucional.ps1'));
    writeFileSync(join(target, 'backend', 'scripts', 'manage-dev.ps1'), 'throw "Unexpected launcher call"');
    writeFileSync(join(target, '.local', 'eval-dev', 'state.json'), '{"database":"eval_dev","prepared":true}');
    const result = spawnSync('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
      join(source, 'iniciar-eval-institucional.ps1'),
    ], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Expected a prepared eval_institucional database/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
