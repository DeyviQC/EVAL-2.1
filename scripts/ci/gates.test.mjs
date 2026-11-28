import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectFiles, pintArgs, PINT_FIX_PASSES } from './gates.mjs';

// Gradual gates only look at the files a pull request adds or modifies, inside the EVAL code.
test('selects changed EVAL source files by tool and skips everything else', () => {
  const changed = [
    'backend/app/Http/EvalHttpApplication.php',
    'backend/dev-runtime/router.php',
    'backend/vendor/laravel/framework/src/Foo.php',
    'backend/database/migrations/2026_10_07_000001_create_academic_write_guard.php',
    'aula-php/app/auth.php',
    'frontend/src/features/academic-foundation/session.ts',
    'frontend/src/features/academic-foundation/AccountWorkspace.tsx',
    'frontend/src/styles/app.css',
    'frontend/package.json',
    'frontend/dist/assets/index.js',
    'frontend/.test-build/x.js',
    'frontend/node_modules/a/b.ts',
    'docs/operaciones/subdominio-docente.md',
    'openspec/changes/x/proposal.md',
  ];
  assert.deepEqual(selectFiles(changed), {
    php: ['backend/app/Http/EvalHttpApplication.php', 'backend/dev-runtime/router.php'],
    prettier: ['frontend/src/features/academic-foundation/session.ts', 'frontend/src/features/academic-foundation/AccountWorkspace.tsx', 'frontend/src/styles/app.css', 'frontend/package.json'],
    lint: ['frontend/src/features/academic-foundation/session.ts', 'frontend/src/features/academic-foundation/AccountWorkspace.tsx'],
  });
});

test('nothing changed means nothing to check', () => {
  assert.deepEqual(selectFiles([]), { php: [], prettier: [], lint: [] });
});

test('a base that no longer exists falls back to origin/main', async () => {
  const { resolveBase } = await import('./gates.mjs');
  assert.equal(resolveBase('abc123', () => true), 'abc123');
  assert.equal(resolveBase('deadbeef', () => false), 'origin/main');
});

test('pint check never reuses a previous cache and fix runs until it converges', () => {
  const check = pintArgs('check', 'C:/tmp/run-1');
  assert.ok(check.includes('--test'));
  assert.deepEqual(check.filter(a => a.startsWith('--cache-file=')), ['--cache-file=C:/tmp/run-1/pint.cache']);
  assert.notDeepEqual(pintArgs('check', 'C:/tmp/run-2'), check);
  assert.ok(!pintArgs('fix', 'C:/tmp/run-1').includes('--test'));
  assert.equal(PINT_FIX_PASSES, 2);
});
