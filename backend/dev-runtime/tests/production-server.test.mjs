import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Run from the repository root, like the other dev-runtime tests.
const read = (path) => readFileSync(resolve(path), 'utf8');
const expected = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
};

test('PHP, the Node proxy and IIS send the same security headers and no HSTS', () => {
  const php = read('backend/app/Http/EvalHttpApplication.php');
  const proxy = read('backend/dev-runtime/https-proxy.mjs');
  const iis = read('deploy/windows/iis/web.config');
  for (const [name, value] of Object.entries(expected)) {
    assert.ok(php.includes(`'${name}' => '${value}'`), `PHP ${name}`);
    assert.ok(proxy.includes(`'${name}':'${value}'`), `proxy ${name}`);
    assert.ok(iis.includes(`serverVariable="RESPONSE_${name.replaceAll('-', '_')}"`) && iis.includes(`value="${value}"`), `IIS ${name}`);
  }
  for (const text of [php, proxy, iis]) assert.doesNotMatch(text, /Strict-Transport-Security/i);
});

test('IIS rewrites: root to index.html, existing assets static, everything else to index.php', () => {
  const iis = read('deploy/windows/iis/web.config');
  assert.match(iis, /<match url="\^\$" \/>\s*<action type="Rewrite" url="index\.html" \/>/);
  assert.match(iis, /matchType="IsFile"/);
  assert.match(iis, /<match url="\.\*" \/>\s*<action type="Rewrite" url="index\.php" \/>/);
  assert.match(iis, /cacheControlMaxAge="365\.00:00:00" cacheControlCustom="immutable"/);
  assert.match(iis, /scriptProcessor="__PHP_CGI__\|__PHP_ARGS__"/);
});

test('production entry point has no proxy key and uses the Production unit', () => {
  const entry = read('backend/public/index.php');
  const config = read('backend/runtime/production-config.php');
  assert.doesNotMatch(entry + config, /EVAL_PROXY_KEY/);
  assert.match(config, /'EVAL_UNIT' => 'Production'/);
  assert.match(config, /'EVAL_APP_ENV' => 'production'/);
  assert.match(read('backend/scripts/database.php'), /\$unit === 'Production'/);
});

test('the development router no longer declares env=testing', () => {
  assert.doesNotMatch(read('backend/dev-runtime/router.php') + read('backend/app/Http/EvalHttpApplication.php'), /'env'\s*=>\s*'testing'/);
});
