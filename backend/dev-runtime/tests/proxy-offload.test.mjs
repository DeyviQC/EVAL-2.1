import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// End-to-end wiring of https-proxy.mjs with a fake PHP upstream: offload on GET, fallback to PHP
// for files outside the storage roots, no offload on POST, and refused underscore headers.
const openssl = spawnSync('openssl', ['version'], { encoding: 'utf8' });
const skip = openssl.status === 0 ? false : 'openssl not available';
const KEY = 'k'.repeat(64);

function freePort() {
  return new Promise(done => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });
}

function request(port, path, { method = 'GET', headers = {} } = {}) {
  return new Promise((done, fail) => {
    const req = https.request({ host: '127.0.0.1', port, path, method, headers, rejectUnauthorized: false }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', fail);
    req.end(method === 'POST' ? 'x' : undefined);
  });
}

test('proxy offloads stored files, falls back to PHP outside its roots and never on POST', { skip, timeout: 30000 }, async () => {
  const base = mkdtempSync(join(tmpdir(), 'eval-proxy-'));
  const materials = join(base, 'materials');
  const outside = join(base, 'outside');
  mkdirSync(materials); mkdirSync(join(base, 'deliveries')); mkdirSync(outside);
  const inside = join(materials, 'a'.repeat(64));
  writeFileSync(inside, 'bytes from node');
  const elsewhere = join(outside, 'b'.repeat(64));
  writeFileSync(elsewhere, 'never sent by node');
  const cert = join(base, 'cert.pem'), key = join(base, 'key.pem');
  spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' });

  const seen = [];
  const upstream = http.createServer((req, res) => {
    seen.push({ path: req.url, method: req.method, offload: req.headers['x-eval-file-offload'], key: req.headers['x-eval-proxy-key'], client: req.headers['x-eval-client-ip'] });
    req.resume();
    const offload = req.headers['x-eval-file-offload'] === '1';
    if (req.url === '/in' && offload) return res.writeHead(200, { 'content-type': 'text/plain', 'x-eval-file': inside }).end();
    if (req.url === '/out' && offload) return res.writeHead(200, { 'content-type': 'text/plain', 'x-eval-file': elsewhere }).end();
    res.writeHead(200, { 'content-type': 'text/plain' }).end('bytes from php');
  });
  await new Promise(done => upstream.listen(0, '127.0.0.1', done));
  const port = await freePort();
  const proxyPath = fileURLToPath(new URL('../https-proxy.mjs', import.meta.url));
  const proxy = spawn(process.execPath, [proxyPath, String(port), String(upstream.address().port), cert, key], {
    env: { ...process.env, EVAL_PROXY_KEY: KEY, EVAL_MATERIAL_ROOT: materials, EVAL_UI_ENABLED: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  proxy.stderr.on('data', d => { stderr += d; });
  try {
    await new Promise((done, fail) => {
      proxy.stdout.on('data', d => { if (String(d).includes('READY')) done(); });
      proxy.on('exit', code => fail(new Error(`proxy exited ${code}: ${stderr}`)));
    });

    const sent = await request(port, '/in');
    assert.equal(sent.status, 200);
    assert.equal(sent.body.toString(), 'bytes from node');
    assert.equal(sent.headers['x-eval-file'], undefined);
    assert.deepEqual(seen.at(-1), { path: '/in', method: 'GET', offload: '1', key: KEY, client: '127.0.0.1' });

    const before = seen.length;
    const fallback = await request(port, '/out');
    assert.equal(fallback.status, 200);
    assert.equal(fallback.body.toString(), 'bytes from php');
    assert.equal(fallback.headers['x-eval-file'], undefined);
    assert.deepEqual(seen.slice(before).map(s => s.offload), ['1', undefined]);
    // stderr arrives on its own pipe; wait for the line instead of racing it.
    for (const deadline = Date.now() + 2000; !/outside proxy roots/.test(stderr) && Date.now() < deadline;) await new Promise(r => setTimeout(r, 20));
    assert.match(stderr, /outside proxy roots/);

    await request(port, '/post', { method: 'POST', headers: { 'content-length': '1' } });
    assert.equal(seen.at(-1).offload, undefined);

    // The proxy owns the client address: a client cannot set it.
    assert.equal((await request(port, '/in', { headers: { 'x-eval-client-ip': '10.9.9.9' } })).status, 400);

    const refused = await request(port, '/in', { headers: { x_eval_file_offload: '1' } });
    assert.equal(refused.status, 400);
  } finally {
    proxy.kill();
    upstream.close();
    rmSync(base, { recursive: true, force: true });
  }
});
