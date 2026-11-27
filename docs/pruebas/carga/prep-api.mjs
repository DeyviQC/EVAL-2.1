// Load-test data through the public API, on the DISPOSABLE eval_carga copy only:
// activates two planned assignments, publishes one open activity per section with an active
// assignment, uploads one 100 MB video material, and writes load-data.json for k6.
// Usage: NODE_TLS_REJECT_UNAUTHORIZED=0 node prep-api.mjs <base-url> <accounts.json> <out-dir>
// Env: EVAL_CARGA_LOAD_PASSWORD (staff accounts). In eval_carga students keep password = login.
import { readFileSync, writeFileSync, existsSync, openSync, writeSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { assignmentsToActivate } from './prep-plan.mjs';

const [base, accountsPath, outDir] = process.argv.slice(2);
const staffPassword = process.env.EVAL_CARGA_LOAD_PASSWORD;
if (!base || !accountsPath || !outDir || !staffPassword) throw new Error('usage: prep-api.mjs <base-url> <accounts.json> <out-dir>');
const accounts = JSON.parse(readFileSync(accountsPath, 'utf8').replace(/^﻿/, ''));

async function login(user, password) {
  const s = { cookie: '', csrf: '' };
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, { method, body, headers: { Origin: base, Cookie: s.cookie, 'X-CSRF-TOKEN': s.csrf, ...headers } });
    const set = r.headers.getSetCookie?.() ?? [];
    for (const c of set) { const kv = c.split(';')[0]; if (kv.includes('=')) s.cookie = kv; }
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* binary or empty */ }
    if (json?.csrf_token) s.csrf = json.csrf_token;
    return { status: r.status, json };
  };
  await call('GET', '/auth/session');
  const r = await call('POST', '/auth/login', JSON.stringify({ login: user, password }), { 'Content-Type': 'application/json' });
  if (r.status !== 200) throw new Error(`login failed (${r.status})`);
  return call;
}

function makeFile(path, bytes, head, tail = Buffer.alloc(0)) {
  if (existsSync(path)) return;
  const fd = openSync(path, 'w'); writeSync(fd, head);
  const chunk = randomBytes(1024 * 1024); let left = bytes - head.length - tail.length;
  while (left > 0) { const n = Math.min(left, chunk.length); writeSync(fd, chunk, 0, n); left -= n; }
  writeSync(fd, tail); closeSync(fd);
}
const pdf = join(outDir, 'entrega-5mb.pdf');
makeFile(pdf, 5 * 1024 * 1024, Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1'), Buffer.from('\n%%EOF\n'));
const mp4 = join(outDir, 'video-100mb.mp4');
makeFile(mp4, 100 * 1024 * 1024, Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'));

// 1. Activate only the missing sections needed for a repeatable load workload.
const vp = await login(accounts.vice_principal, staffPassword);
const toActivate = assignmentsToActivate(accounts.assignments, accounts.students, 120, 30);
for (const a of toActivate) {
  const r = await vp('POST', `/academic/assignments/${a.id}/activate`, '{}', { 'Content-Type': 'application/json' });
  if (r.status !== 200) throw new Error(`activate ${a.id}: ${r.status} ${JSON.stringify(r.json)}`);
  a.state = 'active';
}

// 2. One open activity per section (first active assignment of each section).
const chosen = new Map();
for (const a of accounts.assignments) if (a.state === 'active' && !chosen.has(a.section_id)) chosen.set(a.section_id, a);
const due = new Date(Date.now() + 14 * 86400e3).toISOString().slice(0, 10);
const deliveries = [];
let videoTeacher = null;
for (const [section, a] of chosen) {
  const t = await login(a.teacher_login, staffPassword);
  const r = await t('POST', `/education/courses/${a.id}/activities`, JSON.stringify({ title: 'Prueba de carga (timbre)', instructions: 'Entrega de prueba.', due_on: due }), { 'Content-Type': 'application/json' });
  if (r.status !== 200 && r.status !== 201) throw new Error(`publish ${a.id}: ${r.status} ${JSON.stringify(r.json)}`);
  const activity = r.json.data.id;
  for (const s of accounts.students[section] ?? []) deliveries.push({ login: s, activity });
  if (!videoTeacher || (accounts.students[section]?.length ?? 0) > (accounts.students[videoTeacher.section]?.length ?? 0)) videoTeacher = { call: t, assignment: a.id, section };
}

// 3. 100 MB video material in the largest section.
const form = new FormData();
form.append('title', 'Video de prueba de carga (100 MB)');
form.append('file', new Blob([readFileSync(mp4)], { type: 'video/mp4' }), 'video-100mb.mp4');
const up = await videoTeacher.call('POST', `/academic/my-courses/${videoTeacher.assignment}/materials`, form);
if (up.status !== 201) throw new Error(`video upload: ${up.status} ${JSON.stringify(up.json)}`);
const viewers = (accounts.students[videoTeacher.section] ?? []).slice(0, 30);

const data = { deliveries: deliveries.slice(0, 120), video: { material: up.json.data.id, viewers }, activated: toActivate.map(a => a.id), sections: [...chosen.keys()] };
writeFileSync(join(outDir, 'load-data.json'), JSON.stringify(data, null, 1));
console.log(`deliveries=${data.deliveries.length} sections=${data.sections.length} video=${data.video.material} viewers=${viewers.length} activated=${data.activated}`);
