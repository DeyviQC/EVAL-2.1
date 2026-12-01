#!/usr/bin/env node
// Gradual quality gates: formatting (Pint, Prettier) and lint (oxlint) on the files a change adds
// or modifies, so four people can keep working without a repository-wide reformat.
//
//   node scripts/ci/gates.mjs check [--base <ref>]   CI: fail when a changed file is not clean
//   node scripts/ci/gates.mjs fix   [--base <ref>]   locally: format the changed files
//
// The base defaults to GATES_BASE or origin/main. Locally, uncommitted and untracked files count too.
// oxlint reads whole files, so it fails only on findings the base version of each file did not have.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
  const files = new Set(git('diff', '--name-only', '--diff-filter=ACMR', `${base}...HEAD`));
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

/**
 * The findings in head that the base did not already have. Line numbers shift as a file changes,
 * so findings are matched by file, rule and message, and only extra occurrences count as new.
 * oxlint may list the same quoted names in another order after a reformat, so their order is ignored.
 */
export function newFindings(head, base) {
  const names = message => (message.match(/'[^']*'/g) ?? []).sort().join(',');
  const key = f => `${f.filename}\u0000${f.code}\u0000${f.message.replace(/'[^']*'/g, "''")}\u0000${names(f.message)}`;
  const known = new Map();
  for (const f of base) known.set(key(f), (known.get(key(f)) ?? 0) + 1);
  return head.filter(f => {
    const left = known.get(key(f)) ?? 0;
    if (left === 0) return true;
    known.set(key(f), left - 1);
    return false;
  });
}

/** Runs oxlint on the given files (relative to cwd) and returns its diagnostics, or null when it cannot report. */
function oxlintDiagnostics(oxlintArgs, cwd, files) {
  const diagnostics = [];
  for (let i = 0; i < files.length; i += 40) {
    const result = spawnSync(process.execPath, [...oxlintArgs, '--format', 'json', ...files.slice(i, i + 40)], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (result.error) { console.error(`oxlint: ${result.error.message}`); return null; }
    const start = result.stdout.indexOf('{');
    try {
      diagnostics.push(...JSON.parse(result.stdout.slice(start)).diagnostics);
    } catch {
      console.error(`oxlint: unreadable output\n${result.stdout}${result.stderr}`);
      return null;
    }
  }
  return diagnostics;
}

function lintNewFindings(base, frontend, files) {
  if (files.length === 0) return true;
  const oxlintArgs = [join(frontend, 'node_modules', 'oxlint', 'bin', 'oxlint'), '-c', join(frontend, '.oxlintrc.json'), '--deny-warnings'];
  const head = oxlintDiagnostics(oxlintArgs, frontend, files);
  if (head === null) return false;
  let known = [];
  if (head.length > 0) {
    // The base versions are linted in a scratch copy with the same relative paths, so findings match.
    const mergeBase = git('merge-base', base, 'HEAD')[0];
    const scratch = mkdtempSync(join(tmpdir(), 'eval-oxlint-base-'));
    try {
      const present = [];
      for (const file of files) {
        let source;
        try {
          source = execFileSync('git', ['show', `${mergeBase}:frontend/${file.replaceAll('\\', '/')}`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
        } catch {
          continue; // new in this change: every finding is new
        }
        mkdirSync(dirname(join(scratch, file)), { recursive: true });
        writeFileSync(join(scratch, file), source);
        present.push(file);
      }
      const baseDiagnostics = present.length === 0 ? [] : oxlintDiagnostics(oxlintArgs, scratch, present);
      if (baseDiagnostics === null) return false;
      known = baseDiagnostics;
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
  const fresh = newFindings(head, known);
  for (const f of fresh) {
    const line = f.labels?.[0]?.span?.line;
    console.error(`${f.filename}${line ? `:${line}` : ''}  ${f.code}  ${f.message}`);
  }
  const old = head.length - fresh.length;
  console.log(`oxlint: ${fresh.length === 0 ? 'ok' : 'FAILED'} (${files.length} file${files.length === 1 ? '' : 's'}, ${fresh.length} new finding${fresh.length === 1 ? '' : 's'}${old ? `, ${old} already on the base` : ''})`);
  return fresh.length === 0;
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
  const requested = baseIndex >= 0 ? argv[baseIndex + 1] : (process.env.GATES_BASE || 'origin/main');
  if (!requested) { console.error('usage: gates.mjs check|fix [--base <ref>]'); return 2; }
  const base = resolveBase(requested, commitExists);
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
    lintNewFindings(base, frontend, inFrontend(lint)),
  ];
  if (php.length + prettier.length + lint.length === 0) console.log(`gates: no changed EVAL source files against ${base}`);
  return results.every(Boolean) ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));
