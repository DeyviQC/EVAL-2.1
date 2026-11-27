// Functional check for A4 (session/role caching must not weaken revocation), on eval_carga only.
// Usage: NODE_TLS_REJECT_UNAUTHORIZED=0 node check-session.mjs <base-url> <student-login>
// Prints the statuses; the old cookie must be rejected after logout.
const [base, user] = process.argv.slice(2);
const jar = { cookie: '', csrf: '' };
async function call(method, path, body, cookie = jar.cookie) {
  const r = await fetch(base + path, { method, body, headers: { Origin: base, Cookie: cookie, 'X-CSRF-TOKEN': jar.csrf, 'Content-Type': 'application/json' } });
  for (const c of r.headers.getSetCookie()) jar.cookie = c.split(';')[0];
  const json = await r.json().catch(() => null);
  if (json?.csrf_token) jar.csrf = json.csrf_token;
  return r.status;
}
await call('GET', '/auth/session');
const out = { login: await call('POST', '/auth/login', JSON.stringify({ login: user, password: user })) };
const loggedCookie = jar.cookie;
for (const p of ['/academic/navigation', '/education/courses', '/notifications']) out[p] = await call('GET', p);
out.logout = await call('POST', '/auth/logout', '{}');
out.oldCookieAfterLogout = await call('GET', '/education/courses', undefined, loggedCookie);
console.log(JSON.stringify(out));
if (out.oldCookieAfterLogout !== 401) process.exit(1);
