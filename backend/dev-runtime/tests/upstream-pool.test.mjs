import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUpstreamPool } from '../upstream-pool.mjs';

// The PHP built-in server handles one request at a time per worker. The pool must never
// hand a busy worker a second request: queued requests wait for the first free worker.

test('hands each request a free worker and never two at once to the same worker', async () => {
  const pool = createUpstreamPool([8001, 8002]);
  const first = await pool.acquire();
  const second = await pool.acquire();
  assert.deepEqual([first.port, second.port].sort(), [8001, 8002]);
  assert.equal(pool.stats().busy, 2);
});

test('queues requests in arrival order and gives them the first worker released', async () => {
  const pool = createUpstreamPool([8001]);
  const held = await pool.acquire();
  const order = [];
  const a = pool.acquire().then(lease => { order.push('a'); return lease; });
  const b = pool.acquire().then(lease => { order.push('b'); return lease; });
  assert.equal(pool.stats().queued, 2);
  held.release();
  const leaseA = await a;
  assert.equal(leaseA.port, 8001);
  assert.deepEqual(order, ['a']);
  leaseA.release();
  await b;
  assert.deepEqual(order, ['a', 'b']);
});

test('a second release of the same lease does not free the worker twice', async () => {
  const pool = createUpstreamPool([8001]);
  const lease = await pool.acquire();
  lease.release();
  lease.release();
  const next = await pool.acquire();
  let thirdGranted = false;
  pool.acquire().then(() => { thirdGranted = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(thirdGranted, false);
  assert.equal(pool.stats().busy, 1);
  next.release();
});

test('a cancelled waiter leaves the queue and never takes a worker', async () => {
  const pool = createUpstreamPool([8001]);
  const held = await pool.acquire();
  const controller = new AbortController();
  const cancelled = pool.acquire(controller.signal);
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  assert.equal(pool.stats().queued, 0);
  held.release();
  assert.equal(pool.stats().busy, 0);
});

test('rejects an empty worker list', () => {
  assert.throws(() => createUpstreamPool([]), /at least one upstream/);
});
