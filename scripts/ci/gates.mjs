#!/usr/bin/env node
// Gradual quality gates: formatting (Pint, Prettier) and lint (oxlint) on the files a change adds
// or modifies, so four people can keep working without a repository-wide reformat.
//
//   node scripts/ci/gates.mjs check [--base <ref>]   CI: fail when a changed file is not clean
//   node scripts/ci/gates.mjs fix   [--base <ref>]   locally: format the changed files
//
// The base defaults to GATES_BASE or origin/main. Locally, uncommitted and untracked files count too.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GENERATED = /(^|\/)(vendor|node_modules|dist|\.test-build|test-results)\//;

/** Splits changed repository paths into the files each tool owns. */
export function selectFiles(changed) {
  const files = changed.filter(path => !GENERATED.test(path));
  return {
    php: files.filter(p => p.startsWith('backend/') && p.endsWith('.php') && !p.startsWith('backend/database/migrations/')),
    prettier: files.filter(p => p.startsWith('frontend/') && /\.(ts|tsx|css|json)$/.test(p)),
    lint: files.filter(p => p.startsWith('frontend/') && /\.(ts|tsx)$/.test(p)),
  };
}

function git(...args) {
  // quotePath=false keeps non-ASCII paths readable instead of octal-escaped (and then skipped).
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);
}

/** The diff base, or origin/main when it no longer exists (for example after a force-push). */
export function resolveBase(base, exists) {
  if (exists(base)) return base;
  console.log(`gates: base ${base} is not available; comparing with origin/main`);
  return 'origin/main';
}

function commitExists(ref) {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function changedFiles(base) {
  const files = new Set(git('diff', '--name-only', '--diff-filter=ACMR', `${resolveBase(base, commitExists)}...HEAD`));
  if (!process.env.CI) {
    for (const f of git('diff', '--name-only', '--diff-filter=ACMR', 'HEAD')) files.add(f);
    for (const f of git('ls-files', '--others', '--exclude-standard')) files.add(f);
  }
  return [...files].filter(f => existsSync(join(root, f)));
}

// Pint can need a second pass to converge on dense legacy files.
export const PINT_FIX_PASSES = 2;

/**
 * Pint arguments with a cache private to this run: a shared cache would remember files a previous
 * `fix` marked as clean and let `check` pass locally while CI, with no cache, fails.
 */
export function pintArgs(mode, cacheDir) {
  return [...(mode === 'check' ? ['--test'] : []), `--cache-file=${cacheDir}/pint.cache`];
}

function run(label, command, args, cwd, files) {
  if (files.length === 0) return true;
  let ok = true;
  // Chunks keep each command line under the Windows limit.
  for (let i = 0; i < files.length; i += 40) {
    const result = spawnSync(command, [...args, ...files.slice(i, i + 40)], { cwd, stdio: 'inherit' });
    if (result.error) { console.error(`${label}: ${result.error.message}`); return false; }
    ok = ok && result.status === 0;
  }
  console.log(`${label}: ${ok ? 'ok' : 'FAILED'} (${files.length} file${files.length === 1 ? '' : 's'})`);
  return ok;
}

function main(argv) {
  const mode = argv[0];
  if (mode !== 'check' && mode !== 'fix') { console.error('usage: gates.mjs check|fix [--base <ref>]'); return 2; }
  const baseIndex = argv.indexOf('--base');
  const base = baseIndex >= 0 ? argv[baseIndex + 1] : (process.env.GATES_BASE || 'origin/main');
  if (!base) { console.error('usage: gates.mjs check|fix [--base <ref>]'); return 2; }
  const { php, prettier, lint } = selectFiles(changedFiles(base));
  const backend = join(root, 'backend'), frontend = join(root, 'frontend');
  const inBackend = files => files.map(f => relative(backend, join(root, f)));
  const inFrontend = files => files.map(f => relative(frontend, join(root, f)));
  const node = process.execPath;
  // EVAL_PHP / EVAL_PHP_INI point at the bundled runtime on Windows (it needs mbstring from its php.ini).
  const pint = () => {
    const cacheDir = mkdtempSync(join(tmpdir(), 'eval-pint-'));
    try {
      return run('pint', process.env.EVAL_PHP || 'php', [...(process.env.EVAL_PHP_INI ? ['-c', process.env.EVAL_PHP_INI] : []), join(backend, 'vendor', 'bin', 'pint'), ...pintArgs(mode, cacheDir)], backend, inBackend(php));
    } finally {
      rmSync(cacheDir, { recursive: true, force: true });
    }
  };
  if (mode === 'fix') for (let pass = 1; pass < PINT_FIX_PASSES; pass++) pint();
  const results = [
    pint(),
    run('prettier', node, [join(frontend, 'node_modules', 'prettier', 'bin', 'prettier.cjs'), mode === 'check' ? '--check' : '--write'], frontend, inFrontend(prettier)),
    run('oxlint', node, [join(frontend, 'node_modules', 'oxlint', 'bin', 'oxlint'), '-c', '.oxlintrc.json', '--deny-warnings'], frontend, inFrontend(lint)),
  ];
  if (php.length + prettier.length + lint.length === 0) console.log(`gates: no changed EVAL source files against ${base}`);
  return results.every(Boolean) ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));
