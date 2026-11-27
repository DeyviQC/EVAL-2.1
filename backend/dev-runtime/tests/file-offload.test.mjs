import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseRange, createStoredFileSender, OFFLOAD_HEADER } from '../file-offload.mjs';

test('parseRange answers single satisfiable ranges and ignores what it cannot honor', () => {
  assert.deepEqual(parseRange(undefined, 1000), { status: 200 });
  assert.deepEqual(parseRange('bytes=100-199', 1000), { status: 206, start: 100, end: 199 });
  assert.deepEqual(parseRange('bytes=900-', 1000), { status: 206, start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=950-5000', 1000), { status: 206, start: 950, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { status: 206, start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-5000', 1000), { status: 206, start: 0, end: 999 });
  assert.deepEqual(parseRange('bytes=1000-', 1000), { status: 416 });
  assert.deepEqual(parseRange('bytes=-0', 1000), { status: 416 });
  assert.deepEqual(parseRange('bytes=0-1,5-9', 1000), { status: 200 });
  assert.deepEqual(parseRange('bytes=200-100', 1000), { status: 200 });
  assert.deepEqual(parseRange('items=0-1', 1000), { status: 200 });
  assert.deepEqual(parseRange('bytes=0-', 0), { status: 416 });
});

function fixture() {
  const base = mkdtempSync(join(tmpdir(), 'eval-offload-'));
  const materials = join(base, 'materials');
  mkdirSync(materials);
  mkdirSync(join(base, 'deliveries'));
  const file = join(materials, 'a'.repeat(64));
  writeFileSync(file, Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256)));
  const outside = join(base, 'secret.txt');
  writeFileSync(outside, 'not a stored file');
  return { base, materials, file, outside };
}

// A fake upstream answer carrying the offload header, sent through a real HTTP server.
async function serve(sender, path, requestHeaders = {}, method = 'GET') {
  const server = http.createServer((request, response) => {
    const upstream = { statusCode: 200, headers: { 'content-type': 'video/mp4', etag: '"abc"', 'cache-control': 'private', 'accept-ranges': 'bytes', 'content-length': '0', [OFFLOAD_HEADER]: path } };
    // The sender answers false, writing nothing, when the proxy must fall back to PHP.
    if (sender(upstream, request, response) === false) { response.writeHead(599); response.end('fallback'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    return await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method, headers: requestHeaders }, res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end();
    });
  } finally {
    server.close();
  }
}

test('sends the whole stored file with upstream headers and without the internal path', async () => {
  const f = fixture();
  try {
    const r = await serve(createStoredFileSender([f.materials]), f.file);
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 1000);
    assert.equal(r.headers['content-length'], '1000');
    assert.equal(r.headers['content-type'], 'video/mp4');
    assert.equal(r.headers.etag, '"abc"');
    assert.equal(r.headers[OFFLOAD_HEADER], undefined);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('answers Range with 206 and the exact bytes, and 416 when unsatisfiable', async () => {
  const f = fixture();
  try {
    const sender = createStoredFileSender([f.materials]);
    const r = await serve(sender, f.file, { range: 'bytes=100-199' });
    assert.equal(r.status, 206);
    assert.equal(r.headers['content-range'], 'bytes 100-199/1000');
    assert.equal(r.headers['content-length'], '100');
    assert.equal(r.body[0], 100);
    assert.equal(r.body.length, 100);
    const bad = await serve(sender, f.file, { range: 'bytes=5000-' });
    assert.equal(bad.status, 416);
    assert.equal(bad.headers['content-range'], 'bytes */1000');
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('If-Range with another validator gets the full file', async () => {
  const f = fixture();
  try {
    const sender = createStoredFileSender([f.materials]);
    const other = await serve(sender, f.file, { range: 'bytes=100-199', 'if-range': '"other"' });
    assert.equal(other.status, 200);
    assert.equal(other.body.length, 1000);
    const same = await serve(sender, f.file, { range: 'bytes=100-199', 'if-range': '"abc"' });
    assert.equal(same.status, 206);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('HEAD gets headers only', async () => {
  const f = fixture();
  try {
    const r = await serve(createStoredFileSender([f.materials]), f.file, {}, 'HEAD');
    assert.equal(r.status, 200);
    assert.equal(r.headers['content-length'], '1000');
    assert.equal(r.body.length, 0);
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});

test('declines a path outside the storage roots, a traversal, or a missing file without answering', async () => {
  const f = fixture();
  try {
    const sender = createStoredFileSender([f.materials]);
    for (const path of [f.outside, join(f.materials, '..', 'secret.txt'), join(f.materials, 'b'.repeat(64)), f.materials, '']) {
      const r = await serve(sender, path);
      assert.equal(r.status, 599, path);
      assert.equal(r.body.toString(), 'fallback');
      assert.equal(r.headers[OFFLOAD_HEADER], undefined);
    }
  } finally { rmSync(f.base, { recursive: true, force: true }); }
});
