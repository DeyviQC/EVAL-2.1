import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The teacher subdomain arrives through cloudflared with Cloudflare's forwarding headers. The proxy
// lets exactly that host through (PHP then checks the Access token); LAN hosts stay strict.
const skip = spawnSync('openssl', ['version']).status === 0 ? false : 'openssl not available';

function freePort() {
  return new Promise(done => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });
}

function request(port, host, headers = {}) {
  return new Promise((done, fail) => {
    const req = https.request({ host: '127.0.0.1', port, path: '/auth/session', headers: { host, ...headers }, rejectUnauthorized: false }, res => {
      res.resume(); res.on('end', () => done(res.statusCode));
    });
    req.on('error', fail);
    req.end();
  });
}

test('external teacher host passes with Cloudflare headers; LAN hosts keep refusing forwarded headers', { skip, timeout: 30000 }, async () => {
  const base = mkdtempSync(join(tmpdir(), 'eval-proxy-ext-'));
  const cert = join(base, 'cert.pem'), key = join(base, 'key.pem');
  spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' });
  const seen = [];
  const upstream = http.createServer((req, res) => { seen.push(req.headers); req.resume(); res.writeHead(200, { 'content-type': 'application/json' }).end('{}'); });
  await new Promise(done => upstream.listen(0, '127.0.0.1', done));
  const port = await freePort();
  const proxy = spawn(process.execPath, [fileURLToPath(new URL('../https-proxy.mjs', import.meta.url)), String(port), String(upstream.address().port), cert, key], {
    env: { ...process.env, EVAL_PROXY_KEY: 'k'.repeat(64), EVAL_EXTERNAL_HOSTS: 'Docentes.Mercedes.test', EVAL_UI_ENABLED: '', EVAL_MATERIAL_ROOT: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await new Promise((done, fail) => {
      proxy.stdout.on('data', d => { if (String(d).includes('READY')) done(); });
      proxy.on('exit', code => fail(new Error(`proxy exited ${code}`)));
    });
    const cloudflare = { 'x-forwarded-for': '190.42.1.7', 'x-forwarded-proto': 'https', 'cdn-loop': 'cloudflare', forwarded: 'for=190.42.1.7',
      'cf-connecting-ip': '190.42.1.7', 'cf-ray': 'abc', 'cf-access-jwt-assertion': 'token' };
    assert.equal(await request(port, 'docentes.mercedes.test', cloudflare), 200);
    const got = seen.at(-1);
    assert.equal(got['x-forwarded-host'], 'docentes.mercedes.test');
    assert.equal(got['cf-access-jwt-assertion'], 'token');
    assert.equal(got['cf-connecting-ip'], '190.42.1.7');
    for (const dropped of ['x-forwarded-for', 'x-forwarded-proto', 'cdn-loop', 'forwarded']) assert.equal(got[dropped], undefined, dropped);
    // Client-owned x-eval-* headers stay forbidden even on the external host.
    assert.equal(await request(port, 'docentes.mercedes.test', { ...cloudflare, 'x-eval-client-ip': '1.2.3.4' }), 400);
    // LAN host: forwarded headers are still refused, and an unknown host never passes.
    assert.equal(await request(port, `127.0.0.1:${port}`, { 'x-forwarded-for': '10.0.0.9' }), 400);
    assert.equal(await request(port, `127.0.0.1:${port}`), 200);
    assert.equal(await request(port, 'otro.mercedes.test', cloudflare), 400);
  } finally {
    proxy.kill();
    upstream.close();
    rmSync(base, { recursive: true, force: true });
  }
});
