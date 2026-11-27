import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createUpstreamPool } from '../upstream-pool.mjs';
import { forwardToUpstream } from '../upstream-forward.mjs';

// Wait until every worker is free again, or give up after one second (a leaked lease).
async function waitIdle(pool, limitMs = 1000) {
  const deadline = Date.now() + limitMs;
  while (pool.stats().busy > 0 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
}

async function upstreamServer(handler) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return server;
}

// Drives forwardToUpstream from a real client request through a front HTTP server.
async function front(upstreamPort, pool, options = {}) {
  const server = http.createServer(async (request, response) => {
    const lease = await pool.acquire();
    if (options.closeBeforeForward) {
      // The client leaves and its 'close' event has already fired when forwarding starts.
      response.destroy();
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    forwardToUpstream({ request, response, lease, headers: { ...request.headers, host: `127.0.0.1:${upstreamPort}` }, errorHeaders: {}, ...options.forward });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return server;
}

function get(port) {
  return new Promise(resolve => {
    const req = http.get({ host: '127.0.0.1', port }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
      res.on('error', () => resolve({ status: 'cut' }));
    });
    req.on('error', () => resolve({ status: 'error' }));
  });
}

test('relays the upstream answer and frees the worker afterwards', async () => {
  const up = await upstreamServer((req, res) => res.end('hello'));
  const pool = createUpstreamPool([up.address().port]);
  const fr = await front(up.address().port, pool);
  try {
    const r = await get(fr.address().port);
    assert.equal(r.status, 200);
    assert.equal(r.body, 'hello');
    await waitIdle(pool);
    assert.equal(pool.stats().busy, 0);
  } finally { fr.closeAllConnections(); fr.close(); up.closeAllConnections(); up.close(); }
});

function postSlowly(port) {
  return new Promise(resolve => {
    const req = http.request({ host: '127.0.0.1', port, method: 'POST', headers: { 'content-length': String(1 << 20) } }, res => { res.resume(); res.on('end', resolve); });
    req.on('error', () => resolve());
    req.write(Buffer.alloc(1024));   // the rest of the body never comes: the client is gone
  });
}

test('a client gone before forwarding starts releases its worker', { timeout: 5000 }, async () => {
  const up = await upstreamServer((req, res) => { req.resume(); req.on('end', () => res.end('late')); });
  const pool = createUpstreamPool([up.address().port]);
  const fr = await front(up.address().port, pool, { closeBeforeForward: true });
  try {
    await postSlowly(fr.address().port);
    await waitIdle(pool);
    assert.equal(pool.stats().busy, 0);
  } finally { fr.closeAllConnections(); fr.close(); up.closeAllConnections(); up.close(); }
});

test('a silent upstream times out, answers 503 and frees the worker', async () => {
  const up = await upstreamServer(() => {});
  const pool = createUpstreamPool([up.address().port]);
  const fr = await front(up.address().port, pool, { forward: { timeoutMs: 100 } });
  try {
    const r = await get(fr.address().port);
    assert.equal(r.status, 503);
    assert.equal(r.body, '{"error":"local_upstream_unavailable"}');
    await waitIdle(pool);
    assert.equal(pool.stats().busy, 0);
  } finally { fr.close(); up.closeAllConnections(); up.close(); }
});

test('an upstream cut mid-answer ends the client response instead of hanging', async () => {
  const up = await upstreamServer((req, res) => { res.writeHead(200, { 'content-length': '100' }); res.write('partial'); setTimeout(() => res.destroy(), 20); });
  const pool = createUpstreamPool([up.address().port]);
  const fr = await front(up.address().port, pool);
  try {
    const r = await Promise.race([get(fr.address().port), new Promise(resolve => setTimeout(() => resolve({ status: 'hung' }), 2000))]);
    assert.notEqual(r.status, 'hung');
    await waitIdle(pool);
    assert.equal(pool.stats().busy, 0);
  } finally { fr.closeAllConnections(); fr.close(); up.closeAllConnections(); up.close(); }
});

test('a declined stored file frees the worker and hands the request to the fallback', async () => {
  const up = await upstreamServer((req, res) => res.writeHead(200, { 'x-eval-file': 'C:\elsewhere' }).end());
  const pool = createUpstreamPool([up.address().port]);
  let fellBack = false;
  const onStoredFileUnavailable = (request, response) => { fellBack = true; response.end('from php'); };
  const fr = await front(up.address().port, pool, { forward: { sendStoredFile: () => false, onStoredFileUnavailable } });
  try {
    const r = await get(fr.address().port);
    assert.equal(r.body, 'from php');
    assert.equal(fellBack, true);
    await waitIdle(pool);
    assert.equal(pool.stats().busy, 0);
  } finally { fr.close(); up.close(); }
});

test('a declined stored file without a fallback answers 502 and leaks no path', async () => {
  const up = await upstreamServer((req, res) => res.writeHead(200, { 'x-eval-file': 'C:\elsewhere' }).end());
  const pool = createUpstreamPool([up.address().port]);
  const fr = await front(up.address().port, pool, { forward: { sendStoredFile: () => false } });
  try {
    const r = await get(fr.address().port);
    assert.equal(r.status, 502);
    assert.equal(r.body, '{"error":"stored_file_unavailable"}');
    assert.equal(r.headers['x-eval-file'], undefined);
  } finally { fr.close(); up.close(); }
});

test('an answer carrying the offload header goes to the stored-file sender and never leaks it', async () => {
  const up = await upstreamServer((req, res) => res.writeHead(200, { 'x-eval-file': 'C:\\secret' }).end());
  const pool = createUpstreamPool([up.address().port]);
  let sent = null;
  const sendStoredFile = (result, request, response) => { sent = result.headers['x-eval-file']; response.end('file'); return true; };
  const fr = await front(up.address().port, pool, { forward: { sendStoredFile } });
  const plain = await front(up.address().port, createUpstreamPool([up.address().port]));
  try {
    const r = await get(fr.address().port);
    assert.equal(r.body, 'file');
    assert.equal(sent, 'C:\\secret');
    await waitIdle(pool);
    assert.equal(pool.stats().busy, 0);
    const leak = await get(plain.address().port);
    assert.equal(leak.headers['x-eval-file'], undefined);
  } finally { fr.close(); plain.close(); up.close(); }
});
