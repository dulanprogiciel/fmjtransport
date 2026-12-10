'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server/app');

process.env.SCRYPT_N = process.env.SCRYPT_N || '16384'; // faster hashing in tests only (production uses N=2^17)
const ADMIN = { email: 'admin@test.local', password: 'Gravel-Hauler-Test-2026' };

function tmpDirs() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fmj-test-'));
  return { dir, dataDir: path.join(dir, 'data'), storageDir: path.join(dir, 'storage') };
}

async function start(opts = {}) {
  const dirs = opts.dirs || tmpDirs();
  const app = createApp({
    dataDir: dirs.dataDir, storageDir: dirs.storageDir, log: opts.log || (() => {}),
    env: { NODE_ENV: 'test', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, ...(opts.env || {}) },
  });
  const server = await new Promise(res => { const s = app.listen(0, () => res(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let stopped = null;
  const stop = () => (stopped = stopped || new Promise(res => server.close(() => { app.locals.close(); res(); })));
  return { app, base, stop, dirs, ctx: app.locals.ctx };
}

/** Logs in and returns a client bound to the session cookie + CSRF token. */
async function login(base, creds = ADMIN) {
  const r = await fetch(`${base}/api/admin/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(creds) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const call = async (method, url, body, { csrf = true, raw = false } = {}) => {
    const headers = { cookie };
    if (csrf) headers['x-csrf-token'] = data.csrfToken;
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(`${base}${url}`, { method, headers, body: payload, redirect: 'manual' });
    if (raw) return res;
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json };
  };
  return { cookie, csrf: data.csrfToken, user: data.user, call };
}

module.exports = { start, login, tmpDirs, ADMIN };
