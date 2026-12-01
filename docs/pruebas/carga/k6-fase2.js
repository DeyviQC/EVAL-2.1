// Phase 2 load test (run against the disposable eval_carga copy only).
//   k6 run -e BASE=https://127.0.0.1:8543 -e DATA=load-data.json -e FILE=entrega-5mb.pdf k6-fase2.js
// Scenarios, all at the same time:
//   navegacion: 120 students browsing (session, navigation, courses, notifications) for 2 minutes;
//   timbre:     120 deliveries with a 5 MB file in 60 s (2 per second), one per student;
//   video:      30 students opening the same 100 MB video and seeking twice (Range requests).
// Exit condition: p95 < 2 s for every request (for the video, time to first byte) and zero errors.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter } from 'k6/metrics';

const BASE = __ENV.BASE || 'https://127.0.0.1:8543';
const data = JSON.parse(open(__ENV.DATA || 'load-data.json'));
const deliveries = new SharedArray('deliveries', () => data.deliveries);
const viewers = new SharedArray('viewers', () => data.video.viewers);
const file = open(__ENV.FILE || 'entrega-5mb.pdf', 'b');
const errors = new Counter('eval_errors');

// ONLY=navegacion,timbre isolates scenarios for diagnosis; the exit condition is the full mix.
const allScenarios = {
  navegacion: { executor: 'constant-vus', vus: 120, duration: '2m', exec: 'browse', startTime: '5s' },
  timbre: { executor: 'constant-arrival-rate', rate: 2, timeUnit: '1s', duration: '60s', preAllocatedVUs: 120, maxVUs: 120, exec: 'deliver', startTime: '20s' },
  video: { executor: 'per-vu-iterations', vus: 30, iterations: 1, exec: 'watch', startTime: '20s', maxDuration: '3m' },
};
const only = (__ENV.ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
for (const name of only) if (!allScenarios[name]) throw new Error(`unknown scenario ${name}`);
const scenarios = only.length ? Object.fromEntries(only.map(n => [n, allScenarios[n]])) : allScenarios;
const kindOf = { navegacion: 'api', timbre: 'delivery', video: 'video' };
const latency = { api: 'http_req_duration{kind:api}', delivery: 'http_req_duration{kind:delivery}', video: 'http_req_waiting{kind:video}' };
const thresholds = { http_req_failed: ['rate==0'], eval_errors: ['count==0'], checks: ['rate==1'] };
for (const name of Object.keys(scenarios)) thresholds[latency[kindOf[name]]] = ['p(95)<2000'];

export const options = {
  insecureSkipTLSVerify: true,   // self-signed LAN certificate of the test server
  setupTimeout: '10m',
  discardResponseBodies: true,
  scenarios,
  thresholds,
};

function headers(s, extra = {}) {
  return Object.assign({ Origin: BASE, Cookie: s.cookie, 'X-CSRF-TOKEN': s.csrf }, extra);
}

function login(user) {
  const jar = http.cookieJar();
  jar.clear(BASE);
  http.get(`${BASE}/auth/session`, { responseType: 'text' });
  const first = jar.cookiesForURL(BASE);
  const name = Object.keys(first)[0];
  const csrf0 = JSON.parse(http.get(`${BASE}/auth/session`, { responseType: 'text' }).body).csrf_token;
  const r = http.post(`${BASE}/auth/login`, JSON.stringify({ login: user, password: user }),
    { headers: { 'Content-Type': 'application/json', Origin: BASE, 'X-CSRF-TOKEN': csrf0 }, responseType: 'text' });
  if (r.status !== 200) throw new Error(`login failed for a load account (${r.status})`);
  const cookie = `${name}=${jar.cookiesForURL(BASE)[name][0]}`;
  jar.clear(BASE);
  return { cookie, csrf: JSON.parse(r.body).csrf_token };
}

export function setup() {
  // In eval_carga students keep password = login (copy of the institutional data); staff use
  // the load password and are not needed here.
  const unique = [...new Set(deliveries.map(d => d.login).concat(viewers))];
  const sessions = {};
  for (const u of unique) sessions[u] = login(u);
  return { sessions };
}

function ok(res, expected, name) {
  const good = check(res, { [`${name} ${expected.join('/')}`]: r => expected.includes(r.status) });
  if (!good) errors.add(1, { name });
}

export function browse(setupData) {
  const d = deliveries[(__VU - 1) % deliveries.length];
  const s = setupData.sessions[d.login];
  const tags = { kind: 'api' };
  ok(http.get(`${BASE}/`, { tags }), [200], 'index');
  ok(http.get(`${BASE}/auth/session`, { headers: headers(s), tags }), [200], 'session');
  ok(http.get(`${BASE}/academic/navigation`, { headers: headers(s), tags }), [200], 'navigation');
  ok(http.get(`${BASE}/education/courses`, { headers: headers(s), tags }), [200], 'courses');
  ok(http.get(`${BASE}/education/activities/${d.activity}`, { headers: headers(s), tags }), [200], 'activity');
  ok(http.get(`${BASE}/notifications`, { headers: headers(s), tags }), [200], 'notifications');
  sleep(2 + Math.random() * 3);
}

export function deliver(setupData) {
  const d = deliveries[__ITER % deliveries.length];
  const s = setupData.sessions[d.login];
  const body = { answer: 'Entrega de prueba de carga.', file: http.file(file, 'entrega.pdf', 'application/pdf') };
  const r = http.post(`${BASE}/education/activities/${d.activity}/deliveries`, body, { headers: headers(s), tags: { kind: 'delivery' }, timeout: '120s' });
  ok(r, [200, 201], 'delivery');
}

export function watch(setupData) {
  const user = viewers[(__VU - 1) % viewers.length];
  const s = setupData.sessions[user];
  const url = `${BASE}/academic/materials/${data.video.material}/file?disposition=inline`;
  const tags = { kind: 'video' };
  // A browser <video> first asks for "bytes=0-", then seeks with explicit ranges.
  ok(http.get(url, { headers: headers(s, { Range: 'bytes=0-' }), tags, timeout: '180s' }), [200, 206], 'video start');
  sleep(5);
  for (const start of [50000000, 90000000]) {
    const r = http.get(url, { headers: headers(s, { Range: `bytes=${start}-${start + 4194303}` }), tags, timeout: '180s' });
    ok(r, [206], 'video seek');
    sleep(3);
  }
}
