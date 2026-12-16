import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// EVAL Lab simulators are single-file pages with inline code. They get their own policy so they can run
// and be framed by EVAL itself, while the application keeps its strict policy.
const LAB_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
const skip = spawnSync('openssl', ['version']).status === 0 ? false : 'openssl not available';

function freePort() {
  return new Promise((done) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => done(port));
    });
  });
}

function get(port, path) {
  return new Promise((done, fail) => {
    const req = https.request(
      { host: '127.0.0.1', port, path, headers: { host: `127.0.0.1:${port}` }, rejectUnauthorized: false },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => done({ status: res.statusCode, headers: res.headers, body }));
      },
    );
    req.on('error', fail);
    req.end();
  });
}

test('the proxy serves lab pages and the lab catalog with their own policy and forwards anything else', { skip, timeout: 30000 }, async () => {
  const base = mkdtempSync(join(tmpdir(), 'eval-lab-assets-'));
  const ui = join(base, 'dist');
  mkdirSync(join(ui, 'simuladores'), { recursive: true });
  writeFileSync(join(ui, 'index.html'), '<!doctype html><title>EVAL</title>');
  writeFileSync(join(ui, 'simuladores', 'laboratorio-caida-libre.html'), '<!doctype html><title>Lab</title><script>1</script>');
  writeFileSync(join(ui, 'simuladores', 'catalog.json'), '{"labs":[]}');
  writeFileSync(join(ui, 'simuladores', 'notas.html'), 'not a lab');
  const cert = join(base, 'cert.pem'), key = join(base, 'key.pem');
  spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' });
  const forwarded = [];
  const upstream = http.createServer((req, res) => {
    forwarded.push(req.url);
    req.resume();
    res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"upstream"}');
  });
  await new Promise((done) => upstream.listen(0, '127.0.0.1', done));
  const port = await freePort();
  const proxy = spawn(
    process.execPath,
    [fileURLToPath(new URL('../https-proxy.mjs', import.meta.url)), String(port), String(upstream.address().port), cert, key],
    { env: { ...process.env, EVAL_PROXY_KEY: 'k'.repeat(64), EVAL_UI_ENABLED: '1', EVAL_UI_ROOT: ui, EVAL_MATERIAL_ROOT: '' }, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  try {
    await new Promise((done, fail) => {
      proxy.stdout.on('data', (d) => {
        if (String(d).includes('READY')) done();
      });
      proxy.on('exit', (code) => fail(new Error(`proxy exited ${code}`)));
    });

    const lab = await get(port, '/simuladores/laboratorio-caida-libre.html');
    assert.equal(lab.status, 200);
    assert.match(lab.headers['content-type'], /^text\/html; charset=utf-8$/);
    assert.equal(lab.headers['content-security-policy'], LAB_CSP);
    assert.equal(lab.headers['cache-control'], 'no-cache');
    assert.equal(lab.headers['x-frame-options'], 'SAMEORIGIN');
    assert.match(lab.body, /<title>Lab<\/title>/);

    const catalog = await get(port, '/simuladores/catalog.json');
    assert.equal(catalog.status, 200);
    assert.match(catalog.headers['content-type'], /^application\/json; charset=utf-8$/);
    assert.equal(catalog.headers['cache-control'], 'no-cache');
    assert.match(catalog.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(catalog.body, '{"labs":[]}');

    // The application keeps its strict policy: no inline code and no framing.
    const index = await get(port, '/');
    assert.equal(index.status, 200);
    assert.match(index.headers['content-security-policy'], /script-src 'self';/);
    assert.match(index.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.doesNotMatch(index.headers['content-security-policy'], /unsafe-inline/);

    for (const path of [
      '/simuladores/notas.html',
      '/simuladores/Laboratorio-caida-libre.html',
      '/simuladores/laboratorio-caida-libre.htm',
      '/simuladores/../index.html',
      '/simuladores/%2e%2e/index.html',
      '/simuladores/sub/laboratorio-x.html',
      '/simuladores/',
    ]) {
      const response = await get(port, path);
      assert.equal(response.status, 404, path);
      assert.equal(response.body, '{"error":"upstream"}', `${path} is not served as a file`);
    }
    assert.ok(forwarded.length >= 6);
  } finally {
    proxy.kill();
    upstream.close();
    rmSync(base, { recursive: true, force: true });
  }
});

test('IIS serves the same lab files statically with the lab policy and no immutable cache', () => {
  const iis = readFileSync(resolve('deploy/windows/iis/web.config'), 'utf8');
  const pattern = new RegExp(iis.match(/<rule name="EVAL static".*?<match url="([^"]+)"/s)?.[1] ?? '^$');
  for (const path of ['simuladores/laboratorio-caida-libre.html', 'simuladores/catalog.json', 'assets/main.js', 'index.html']) {
    assert.ok(pattern.test(path), `IIS serves ${path}`);
  }
  for (const path of ['simuladores/notas.html', 'simuladores/Laboratorio-x.html', 'simuladores/sub/laboratorio-x.html', 'simuladores/../index.php']) {
    assert.equal(pattern.test(path), false, `IIS forwards ${path}`);
  }
  const lab = iis.match(/<preCondition name="IsLabPage">\s*<add input="\{URL\}" pattern="([^"]+)" \/>/)?.[1];
  assert.ok(lab, 'lab page precondition');
  assert.ok(new RegExp(lab).test('/simuladores/laboratorio-newton.html'));
  assert.equal(new RegExp(lab).test('/simuladores/catalog.json'), false);
  assert.match(iis, /<rule name="EVAL lab policy" preCondition="IsLabPage">\s*<match serverVariable="RESPONSE_Content_Security_Policy" pattern="\.\*" \/>/);
  assert.ok(iis.includes(`value="${LAB_CSP}"`), 'IIS lab policy value');
  assert.match(iis, /<rule name="EVAL no-cache for labs" preCondition="IsLabFile">\s*<match serverVariable="RESPONSE_Cache_Control" pattern="\.\*" \/>\s*<action type="Rewrite" value="no-cache" \/>/);
  assert.ok(iis.includes('fileExtension=".json"'), 'IIS JSON MIME');
});
