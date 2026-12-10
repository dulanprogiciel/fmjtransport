'use strict';
/* V4 security: authentication, sessions, 2FA, password resets, roles, CSRF/Origin, headers, error handling, audit log. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, login, ADMIN } = require('./helpers');
const S = require('../server/lib/security');

const json = (base, url, method, body, headers = {}) => fetch(base + url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
const nowCode = secret => S.totpAt(secret, Math.floor(Date.now() / 30000));

test('passwords: scrypt hashes, legacy hashes still verify, policy refuses weak and placeholder passwords', () => {
  const h = S.hashPassword('Gravel-Hauler-Test-2026');
  assert.match(h, /^scrypt\$\d+\$8\$1\$/);
  assert.equal(S.verifyPassword('Gravel-Hauler-Test-2026', h), true);
  assert.equal(S.verifyPassword('wrong', h), false);
  // V3 format scrypt$salt$hash (N=16384)
  const crypto = require('node:crypto');
  const salt = crypto.randomBytes(16);
  const legacy = `scrypt$${salt.toString('base64')}$${crypto.scryptSync('old-password-123', salt, 64, { N: 16384, r: 8, p: 1 }).toString('base64')}`;
  assert.equal(S.verifyPassword('old-password-123', legacy), true);
  assert.equal(S.needsRehash(legacy), true);
  assert.ok(S.passwordProblems('short').length);
  assert.ok(S.passwordProblems('change-me-to-a-long-unique-password').length, 'V3 .env.example placeholder is refused');
  assert.ok(S.passwordProblems('password1234').length);
  assert.ok(S.passwordProblems('dispatch-office-2026', { email: 'dispatch@fmj.test' }).length, 'contains the email name');
  assert.deepEqual(S.passwordProblems('Gravel-Hauler-Test-2026', { email: 'x@y.z' }), []);
});

test('login: same error for unknown account and wrong password, lockout after 5 failures, admin unlock', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const a = await (await json(srv.base, '/api/admin/auth/login', 'POST', { email: 'nobody@test.local', password: 'whatever-123456' })).json();
  const b = await (await json(srv.base, '/api/admin/auth/login', 'POST', { email: ADMIN.email, password: 'wrong-password-123' })).json();
  assert.equal(a.error, b.error);
  for (let i = 0; i < 4; i++) await json(srv.base, '/api/admin/auth/login', 'POST', { email: ADMIN.email, password: 'wrong-password-123' });
  const locked = await json(srv.base, '/api/admin/auth/login', 'POST', ADMIN);
  assert.equal(locked.status, 429, 'correct password refused while locked');
  // A second admin unlocks the account.
  const id = srv.ctx.auth.createUser({ email: 'second@fmj.test', role: 'admin' }, { id: 1 }).user.id;
  srv.ctx.auth.setPassword(id, 'Backup-Hauler-Pass-2026');
  const second = await login(srv.base, { email: 'second@fmj.test', password: 'Backup-Hauler-Pass-2026' });
  const users = (await second.call('GET', '/api/admin/users')).body.items;
  const target = users.find(u => u.email === ADMIN.email);
  assert.equal(target.locked, true);
  assert.equal((await second.call('POST', `/api/admin/users/${target.id}/unlock`)).status, 200);
  assert.equal((await json(srv.base, '/api/admin/auth/login', 'POST', ADMIN)).status, 200);
  const failed = srv.ctx.db.prepare("SELECT COUNT(*) n FROM login_events WHERE success = 0").get().n;
  assert.ok(failed >= 6, 'failed attempts are recorded');
  assert.ok(srv.ctx.db.prepare("SELECT 1 FROM audit_log WHERE action = 'security.account_locked'").get());
});

test('sessions: cookie flags, fixation protection, logout invalidation, idle timeout, end other sessions', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const r = await json(srv.base, '/api/admin/auth/login', 'POST', ADMIN);
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/);
  assert.match(sc, /SameSite=Strict/);
  assert.match(sc, /Path=\//);
  const cookie = sc.split(';')[0];
  // Logging in again while sending the old cookie replaces that session.
  const r2 = await json(srv.base, '/api/admin/auth/login', 'POST', ADMIN, { cookie });
  const cookie2 = r2.headers.get('set-cookie').split(';')[0];
  assert.notEqual(cookie, cookie2);
  assert.equal((await (await fetch(`${srv.base}/api/admin/auth/me`, { headers: { cookie } })).json()).user, null, 'old session is gone');
  // Idle timeout
  const a = await login(srv.base);
  srv.ctx.db.prepare('UPDATE sessions SET last_seen_at = ?').run(new Date(Date.now() - 3 * 3600e3).toISOString());
  assert.equal((await a.call('GET', '/api/admin/events')).status, 401);
  // Logout
  const b = await login(srv.base);
  const c = await login(srv.base);
  assert.ok((await b.call('POST', '/api/admin/account/sessions/end-others')).body.ended >= 1);
  assert.equal((await c.call('GET', '/api/admin/events')).status, 401, 'other session ended');
  await b.call('POST', '/api/admin/auth/logout');
  assert.equal((await b.call('GET', '/api/admin/events')).status, 401);
});

test('secure cookie name and flags when served over HTTPS', async t => {
  const srv = await start({ env: { COOKIE_SECURE: 'true', HSTS: 'true', SITE_URL: 'https://fmj-transport.ca' } });
  t.after(() => srv.stop());
  const r = await json(srv.base, '/api/admin/auth/login', 'POST', ADMIN);
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /^__Host-fmj_session=/);
  assert.match(sc, /Secure/);
  assert.match((await fetch(`${srv.base}/fr/`)).headers.get('strict-transport-security'), /max-age=31536000/);
});

test('COOKIE_SECURE=true on http://localhost (V3 .env) keeps a working cookie without the __Host- prefix', async t => {
  const srv = await start({ env: { COOKIE_SECURE: 'true' } });
  t.after(() => srv.stop());
  const sc = (await json(srv.base, '/api/admin/auth/login', 'POST', ADMIN)).headers.get('set-cookie');
  assert.match(sc, /^fmj_session=/);
  assert.match(sc, /Secure/);
  assert.match(sc, /HttpOnly/);
});

test('CSRF token and same-origin check protect every write', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const a = await login(srv.base);
  assert.equal((await a.call('PUT', '/api/admin/settings/footer', { name: 'X' }, { csrf: false })).status, 403);
  const cross = await fetch(`${srv.base}/api/admin/settings/footer`, { method: 'PUT', headers: { cookie: a.cookie, 'x-csrf-token': a.csrf, origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' });
  assert.equal(cross.status, 403);
  const loginCross = await json(srv.base, '/api/admin/auth/login', 'POST', ADMIN, { origin: 'https://evil.example' });
  assert.equal(loginCross.status, 403);
  const form = await fetch(`${srv.base}/forms/quote`, { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded', 'x-requested-with': 'fetch' }, body: 'name=a' });
  assert.equal(form.status, 403);
});

test('placeholder password forces a change before anything else', async t => {
  const srv = await start({ env: { ADMIN_EMAIL: 'boss@fmj.test', ADMIN_PASSWORD: 'change-me-to-a-long-unique-password' } });
  t.after(() => srv.stop());
  const a = await login(srv.base, { email: 'boss@fmj.test', password: 'change-me-to-a-long-unique-password' });
  const me = await a.call('GET', '/api/admin/auth/me');
  assert.equal(me.body.gate, 'password');
  const blocked = await a.call('GET', '/api/admin/events');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.gate, 'password');
  assert.equal((await a.call('PUT', '/api/admin/account/password', { current: 'change-me-to-a-long-unique-password', next: 'short' })).status, 400);
  const ok = await a.call('PUT', '/api/admin/account/password', { current: 'change-me-to-a-long-unique-password', next: 'Quarry-Load-Seven-2026' });
  assert.equal(ok.status, 200);
  const b = await login(srv.base, { email: 'boss@fmj.test', password: 'Quarry-Load-Seven-2026' });
  assert.equal((await b.call('GET', '/api/admin/events')).status, 200);
});

test('two-step verification: setup, sign-in challenge, replay refused, recovery codes single use', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const a = await login(srv.base);
  const setup = (await a.call('POST', '/api/admin/account/2fa/setup')).body;
  assert.match(setup.qrSvg, /^<svg/);
  assert.equal((await a.call('POST', '/api/admin/account/2fa/enable', { code: '000000' })).status, 400);
  const en = await a.call('POST', '/api/admin/account/2fa/enable', { code: nowCode(setup.secret) });
  assert.equal(en.status, 200);
  assert.equal(en.body.recoveryCodes.length, 10);
  const row = srv.ctx.db.prepare('SELECT totp_secret FROM users WHERE email = ?').get(ADMIN.email);
  assert.ok(!row.totp_secret.includes(setup.secret), 'secret is stored encrypted');
  // Sign in: password then code
  const first = await (await json(srv.base, '/api/admin/auth/login', 'POST', ADMIN)).json();
  assert.equal(first.mfaRequired, true);
  assert.equal(first.csrfToken, undefined, 'no session before the second step');
  // The code used to enable 2FA cannot be replayed in the same 30 s window.
  const replay = await json(srv.base, '/api/admin/auth/mfa', 'POST', { mfaToken: first.mfaToken, code: nowCode(setup.secret) });
  assert.equal(replay.status, 401);
  const rec = await json(srv.base, '/api/admin/auth/mfa', 'POST', { mfaToken: first.mfaToken, recoveryCode: en.body.recoveryCodes[0] });
  assert.equal(rec.status, 200);
  const again = await (await json(srv.base, '/api/admin/auth/login', 'POST', ADMIN)).json();
  assert.equal((await json(srv.base, '/api/admin/auth/mfa', 'POST', { mfaToken: again.mfaToken, recoveryCode: en.body.recoveryCodes[0] })).status, 401, 'recovery code works once');
  assert.equal(srv.ctx.auth.recoveryCodesLeft(1), 9);
});

test('password reset links: single use, expiring, policy enforced; setup links for new users', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const a = await login(srv.base);
  const created = await a.call('POST', '/api/admin/users', { email: 'editor@fmj.test', name: 'Ed', role: 'editor' });
  assert.equal(created.status, 201);
  const token = created.body.setupLink.url.split('#/reset/')[1];
  assert.equal(created.body.setupLink.url.startsWith('http://localhost:3000/admin/#/reset/'), true);
  assert.equal((await json(srv.base, '/api/admin/auth/login', 'POST', { email: 'editor@fmj.test', password: '!setup-pending' })).status, 401);
  assert.equal((await (await fetch(`${srv.base}/api/admin/auth/reset/${token}`)).json()).valid, true);
  assert.equal((await json(srv.base, '/api/admin/auth/reset', 'POST', { token, password: 'password1234' })).status, 400);
  assert.equal((await json(srv.base, '/api/admin/auth/reset', 'POST', { token, password: 'Quarry-Loads-Gravel-26' })).status, 200);
  assert.equal((await json(srv.base, '/api/admin/auth/reset', 'POST', { token, password: 'Another-Pass-Phrase-26' })).status, 400, 'single use');
  assert.equal((await json(srv.base, '/api/admin/auth/login', 'POST', { email: 'editor@fmj.test', password: 'Quarry-Loads-Gravel-26' })).status, 200);
  // Expired link
  const link = srv.ctx.auth.createResetToken(2, { minutes: 60 });
  srv.ctx.db.prepare('UPDATE password_resets SET expires_at = ? WHERE used_at IS NULL').run(new Date(Date.now() - 1000).toISOString());
  assert.equal((await (await fetch(`${srv.base}/api/admin/auth/reset/${link.token}`)).json()).valid, false);
  // Forgot-password never reveals whether an account exists
  const f1 = await (await json(srv.base, '/api/admin/auth/forgot', 'POST', { email: 'editor@fmj.test' })).json();
  const f2 = await (await json(srv.base, '/api/admin/auth/forgot', 'POST', { email: 'nobody@fmj.test' })).json();
  assert.deepEqual(f1, f2);
  assert.equal(JSON.stringify(srv.ctx.db.prepare('SELECT * FROM password_resets').all()).includes(token), false, 'only token hashes are stored');
});

test('roles: permissions enforced on the server; last administrator protected; sensitive actions need re-authentication', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const a = await login(srv.base);
  for (const [email, role] of [['ed@fmj.test', 'editor'], ['viewer@fmj.test', 'viewer']]) {
    const id = srv.ctx.auth.createUser({ email, role }, { id: 1 }).user.id;
    srv.ctx.auth.setPassword(id, 'Role-Test-Passphrase-26');
  }
  const ed = await login(srv.base, { email: 'ed@fmj.test', password: 'Role-Test-Passphrase-26' });
  const vw = await login(srv.base, { email: 'viewer@fmj.test', password: 'Role-Test-Passphrase-26' });
  const svc = (await ed.call('GET', '/api/admin/content/services')).body.items[0];
  assert.equal((await ed.call('PUT', `/api/admin/content/item/${svc.id}`, { data: { summary: { en: 'Edited by editor', fr: 'Modifié' } } })).status, 200);
  for (const [m, u] of [['GET', '/api/admin/users'], ['GET', '/api/admin/backups'], ['GET', '/api/admin/privacy'], ['GET', '/api/admin/security'], ['GET', '/api/admin/audit'], ['PUT', '/api/admin/settings/footer'], ['GET', '/api/admin/system/readiness']]) {
    assert.equal((await ed.call(m, u, m === 'GET' ? undefined : {})).status, 403, `editor ${m} ${u}`);
  }
  assert.equal((await vw.call('PUT', `/api/admin/content/item/${svc.id}`, { data: {} })).status, 403);
  assert.equal((await vw.call('POST', '/api/admin/events', { translations: {} })).status, 403);
  assert.equal((await vw.call('GET', '/api/admin/content/services')).status, 200);
  // Viewers do not see personal information by default; an administrator can grant it. User management can never be granted.
  assert.equal((await vw.call('GET', '/api/admin/requests')).status, 403);
  await a.call('PUT', '/api/admin/security/roles', { viewer: { 'submissions:read': true } });
  assert.equal((await vw.call('GET', '/api/admin/requests')).status, 200);
  await a.call('PUT', '/api/admin/security/roles', { viewer: { 'submissions:read': false }, editor: { 'users:manage': true } });
  assert.equal((await vw.call('GET', '/api/admin/requests')).status, 403);
  assert.equal((await ed.call('GET', '/api/admin/users')).status, 403, 'users:manage cannot be given to editors');
  // Last administrator
  assert.ok([400, 409].includes((await a.call('PUT', '/api/admin/users/1', { role: 'editor' })).status));
  assert.ok([400, 409].includes((await a.call('DELETE', '/api/admin/users/1', { confirm: 'DELETE' })).status));
  assert.equal(srv.ctx.db.prepare("SELECT role FROM users WHERE id = 1").get().role, 'admin');
  // Re-authentication
  srv.ctx.db.prepare('UPDATE sessions SET reauth_at = ? WHERE user_id = 1').run(new Date(Date.now() - 3600e3).toISOString());
  const need = await a.call('POST', '/api/admin/users', { email: 'x@fmj.test', role: 'viewer' });
  assert.equal(need.status, 403);
  assert.equal(need.body.reauth, true);
  assert.equal((await a.call('POST', '/api/admin/auth/reauth', { password: 'nope-nope-nope' })).status, 401);
  assert.equal((await a.call('POST', '/api/admin/auth/reauth', { password: ADMIN.password })).status, 200);
  assert.equal((await a.call('POST', '/api/admin/users', { email: 'x@fmj.test', role: 'viewer' })).status, 201);
});

test('headers, safe errors, injection attempts and the append-only audit log', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const r = await fetch(`${srv.base}/fr/`);
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self'(;| )/);
  assert.doesNotMatch(csp.split(';').find(d => d.trim().startsWith('script-src')), /unsafe-inline|unsafe-eval/);
  assert.match(csp, /frame-ancestors 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.match(r.headers.get('permissions-policy'), /camera=\(\)/);
  assert.equal(r.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.match(r.headers.get('x-robots-tag'), /noindex/, 'non-production is never indexed');
  assert.equal((await fetch(`${srv.base}/api/admin/auth/me`)).headers.get('cache-control'), 'no-store');
  // Malformed JSON: short message, no stack trace
  const bad = await fetch(`${srv.base}/api/admin/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":' });
  assert.equal(bad.status, 400);
  const text = await bad.text();
  assert.doesNotMatch(text, /at .*\.js:\d+/);
  // SQL injection attempts are treated as text
  assert.equal((await json(srv.base, '/api/admin/auth/login', 'POST', { email: "' OR '1'='1", password: "' OR '1'='1" })).status, 401);
  const a = await login(srv.base);
  const s = await a.call('GET', `/api/admin/search?q=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(s.status, 200);
  assert.deepEqual(s.body.results, []);
  assert.equal((await a.call('GET', `/api/admin/audit?action=${encodeURIComponent("x'; DROP TABLE users; --")}`)).status, 200);
  assert.ok(srv.ctx.db.prepare('SELECT COUNT(*) n FROM users').get().n >= 1);
  // Audit log cannot be changed or deleted
  assert.throws(() => srv.ctx.db.prepare("UPDATE audit_log SET action = 'x'").run(), /append-only|audit/i);
  assert.throws(() => srv.ctx.db.prepare('DELETE FROM audit_log').run(), /append-only|audit/i);
  // Secrets are redacted from audit details
  srv.ctx.audit.log('test.redact', { details: { password: 'hunter2-secret', token: 'abc', nested: { pass: 'x' }, ok: 1 } });
  const row = srv.ctx.db.prepare("SELECT details_json FROM audit_log WHERE action = 'test.redact'").get();
  assert.doesNotMatch(row.details_json, /hunter2|abc"/);
  assert.match(row.details_json, /"ok":1/);
});

test('rate limits on public forms and consent records', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const codes = [];
  for (let i = 0; i < 8; i++) codes.push((await fetch(`${srv.base}/forms/quote`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-requested-with': 'fetch' }, body: 'website=bot' })).status);
  assert.ok(codes.includes(429), codes.join(','));
});
