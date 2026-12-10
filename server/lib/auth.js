'use strict';
/**
 * Administrator authentication, sessions, two-factor authentication, password resets and user management.
 * Every permission is enforced on the server; the admin interface only mirrors it.
 */
const crypto = require('node:crypto');
const S = require('./security');

const PERMISSIONS = {
  'admin:read': 'Open the administration panel (read-only views)',
  'content:write': 'Edit website content: homepage, services, fleet, pages, FAQs, careers, navigation, footer',
  'events:write': 'Create, edit and publish company events',
  'clients:write': 'Manage Trusted Clients',
  'media:upload': 'Upload, rename and replace media',
  'media:delete': 'Archive and permanently delete media',
  'seo:write': 'Edit SEO metadata and redirects',
  'legal:write': 'Edit legal pages (privacy policy, cookie policy, terms, accessibility)',
  'submissions:read': 'Read quote requests and career applications (personal information)',
  'submissions:manage': 'Update, export and delete quote requests and career applications',
  'settings:write': 'Change website settings (company, theme, seasonal themes, section settings)',
  'privacy:manage': 'Manage cookie consent, privacy settings, retention and privacy requests',
  'users:manage': 'Create users, change roles, reset passwords, end sessions',
  'security:manage': 'Change security settings and role permissions',
  'backups:manage': 'Create, download, verify and restore backups',
  'audit:read': 'Read the audit log and login history',
  'system:read': 'View system health and readiness',
};
const ALL = Object.keys(PERMISSIONS);
const ROLE_PERMISSIONS = {
  admin: ALL,
  editor: ['admin:read', 'content:write', 'events:write', 'clients:write', 'media:upload'],
  viewer: ['admin:read'],
};
// Permissions an administrator may grant to or remove from editors / viewers. Everything else is administrator-only.
const CONFIGURABLE = {
  editor: ['content:write', 'events:write', 'clients:write', 'media:upload', 'media:delete', 'seo:write', 'legal:write', 'submissions:read', 'submissions:manage'],
  viewer: ['submissions:read'],
};
const ROLES = ['admin', 'editor', 'viewer'];

class AuthError extends Error {
  constructor(message, status = 400, extra = {}) { super(message); this.status = status; Object.assign(this, extra); }
}

const hashPassword = S.hashPassword;
const verifyPassword = S.verifyPassword;
const nowIso = () => new Date().toISOString();

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k) continue;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore malformed cookie */ }
  }
  return out;
}

function can(user, permission) {
  if (!user) return false;
  const perms = user.permissions || ROLE_PERMISSIONS[user.role] || [];
  return perms.includes(permission);
}

function createAuth(db, config, { audit, settings, key, mailer } = {}) {
  const ttlMs = config.sessionTtlHours * 3600e3;
  const idleMs = config.sessionIdleMinutes * 60e3;
  // __Host- prefix only on a real HTTPS address; on http://localhost a Secure cookie (V3 .env had COOKIE_SECURE=true) keeps working without the prefix.
  const COOKIE = config.cookieSecure && config.isHttps ? '__Host-fmj_session' : 'fmj_session';
  const limiter = new S.RateLimiter();
  const mfaChallenges = new Map(); // token -> { userId, expires, tries, ip, ua }
  const MAX_FAILS = 5;
  const LOCK_MS = 15 * 60e3;

  // ---------- Roles ----------
  function rolePermissions() {
    const custom = settings?.get('rolePermissions') || {};
    const out = { admin: [...ALL] };
    for (const role of ['editor', 'viewer']) {
      const base = new Set(ROLE_PERMISSIONS[role]);
      const c = custom[role] || {};
      for (const p of CONFIGURABLE[role]) if (c[p] === true) base.add(p); else if (c[p] === false) base.delete(p);
      out[role] = [...base];
    }
    return out;
  }
  function saveRolePermissions(input, userId) {
    const out = {};
    for (const role of ['editor', 'viewer']) {
      out[role] = {};
      for (const p of CONFIGURABLE[role]) if (typeof input?.[role]?.[p] === 'boolean') out[role][p] = input[role][p];
    }
    settings.set('rolePermissions', out, userId);
    return rolePermissions();
  }
  const securitySettings = () => ({ require2faForAdmins: false, ...(settings?.get('security') || {}) });

  // ---------- Cookies & sessions ----------
  function cookieHeader(token, maxAgeSec) {
    return [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSec}`, config.cookieSecure ? 'Secure' : ''].filter(Boolean).join('; ');
  }

  function createSession(userId, { ip, ua } = {}) {
    const token = S.randomToken(32);
    const csrf = S.randomToken(24);
    const now = nowIso();
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
    db.prepare('INSERT INTO sessions (id, user_id, csrf_token, expires_at, last_seen_at, reauth_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(S.sha256(token), userId, csrf, new Date(Date.now() + ttlMs).toISOString(), now, now, S.truncateIp(ip), S.userAgentShort(ua));
    return { token, csrf, cookie: cookieHeader(token, Math.floor(ttlMs / 1000)) };
  }

  function sessionFromRequest(req) {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    if (!token || token.length > 100) return null;
    const row = db.prepare(`SELECT s.id sid, s.csrf_token, s.expires_at, s.last_seen_at, s.reauth_at, s.created_at screated,
        u.id, u.email, u.name, u.role, u.active, u.must_change_password, u.totp_enabled
      FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`).get(S.sha256(token));
    if (!row) return null;
    const now = Date.now();
    const lastSeen = Date.parse(row.last_seen_at || row.screated?.replace(' ', 'T') + 'Z') || now;
    if (!row.active || Date.parse(row.expires_at) < now || now - lastSeen > idleMs) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(row.sid);
      return null;
    }
    if (now - lastSeen > 60e3) db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(nowIso(), row.sid);
    const perms = rolePermissions()[row.role] || [];
    const sec = securitySettings();
    return {
      sid: row.sid, csrf: row.csrf_token, reauthAt: row.reauth_at,
      user: {
        id: row.id, email: row.email, name: row.name, role: row.role, permissions: perms, totp: Boolean(row.totp_enabled),
        mustChangePassword: Boolean(row.must_change_password),
        mustEnroll2fa: Boolean(sec.require2faForAdmins && row.role === 'admin' && !row.totp_enabled),
      },
    };
  }

  function attach(req, _res, next) {
    const s = sessionFromRequest(req);
    req.session = s;
    req.user = s ? s.user : null;
    next();
  }

  /** Same-origin check for state-changing requests (defence in depth on top of the CSRF token and SameSite cookie). */
  function sameOrigin(req) {
    const origin = req.get('origin');
    if (!origin) return true; // non-browser clients; the CSRF token still applies
    try {
      const o = new URL(origin);
      const host = req.get('host');
      return o.host === host || o.origin === new URL(config.siteUrl).origin;
    } catch { return false; }
  }

  // Paths a signed-in user may use while a password change or 2FA enrolment is still required.
  const GATE_ALLOWED = ['/auth/', '/account/password', '/account/2fa', '/account', '/system/public'];
  function requireAuth(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (!sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin request refused' });
      const sent = req.get('x-csrf-token') || '';
      if (!S.safeEqual(sent, req.session.csrf)) return res.status(403).json({ error: 'Invalid or missing CSRF token' });
    }
    if ((req.user.mustChangePassword || req.user.mustEnroll2fa) && !GATE_ALLOWED.some(p => req.path === p || req.path.startsWith(p))) {
      return res.status(403).json({ error: req.user.mustChangePassword ? 'You must change your password before continuing.' : 'Two-factor authentication must be set up before continuing.', gate: req.user.mustChangePassword ? 'password' : '2fa' });
    }
    next();
  }

  const requirePermission = permission => (req, res, next) => {
    if (!can(req.user, permission)) {
      audit?.log('security.permission_denied', { req, details: { permission, path: req.originalUrl.split('?')[0], method: req.method } });
      return res.status(403).json({ error: 'You do not have permission for this action' });
    }
    next();
  };

  /** Sensitive operations need a password (and 2FA code if enabled) entered within the last 10 minutes. */
  const requireRecentAuth = (minutes = 10) => (req, res, next) => {
    const at = Date.parse(req.session?.reauthAt || 0);
    if (at && Date.now() - at < minutes * 60e3) return next();
    return res.status(403).json({ error: 'Please confirm your password to continue.', reauth: true });
  };

  // ---------- Login ----------
  function logLogin(userId, email, success, reason, { ip, ua } = {}) {
    db.prepare('INSERT INTO login_events (user_id, email, success, reason, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)')
      .run(userId ?? null, String(email || '').slice(0, 200), success ? 1 : 0, reason, S.truncateIp(ip), S.userAgentShort(ua));
    audit?.log(success ? 'auth.login_success' : 'auth.login_failed', { user: userId ? { id: userId, email } : null, details: { email: String(email || '').slice(0, 200), reason } });
  }

  function finishLogin(user, meta, oldToken) {
    if (oldToken) db.prepare('DELETE FROM sessions WHERE id = ?').run(S.sha256(oldToken)); // session fixation: never reuse a pre-login session
    db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ?, last_login_ip = ? WHERE id = ?').run(nowIso(), S.truncateIp(meta.ip), user.id);
    logLogin(user.id, user.email, true, 'ok', meta);
    const session = createSession(user.id, meta);
    return { user: { id: user.id, email: user.email, name: user.name, role: user.role }, ...session };
  }

  function login(email, password, meta = {}, oldToken) {
    const em = String(email || '').trim().slice(0, 200);
    const ipCheck = limiter.hit(`login-ip|${meta.ip}`, 30, 15 * 60e3);
    if (!ipCheck.ok) { logLogin(null, em, false, 'rate-limited', meta); return { error: 'Too many attempts. Try again in a few minutes.', status: 429 }; }
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(em);
    if (!user || !user.active) {
      S.burnTime(password);
      logLogin(user?.id, em, false, user ? 'inactive' : 'unknown-account', meta);
      return { error: 'Invalid email or password', status: 401 };
    }
    if (user.locked_until && Date.parse(user.locked_until) > Date.now()) {
      S.burnTime(password);
      logLogin(user.id, em, false, 'locked', meta);
      return { error: 'Too many attempts. Try again in a few minutes.', status: 429 };
    }
    if (!S.verifyPassword(password, user.password_hash)) {
      const fails = (user.locked_until && Date.parse(user.locked_until) <= Date.now() ? 0 : user.failed_logins) + 1;
      const lock = fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MS).toISOString() : null;
      db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(lock ? 0 : fails, lock, user.id);
      logLogin(user.id, em, false, lock ? 'bad-password-locked' : 'bad-password', meta);
      if (lock) audit?.log('security.account_locked', { user: { id: user.id, email: user.email }, details: { minutes: LOCK_MS / 60e3 } });
      return { error: 'Invalid email or password', status: 401 };
    }
    // Upgrade old hashes transparently (same password, stronger parameters).
    if (S.needsRehash(user.password_hash)) db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(S.hashPassword(password), user.id);
    // Known placeholder or too-short password: the account must set a new one before doing anything else.
    if (S.isPlaceholderPassword(password) || S.passwordProblems(password, { email: user.email }).length) {
      db.prepare('UPDATE users SET must_change_password = 1 WHERE id = ?').run(user.id);
      audit?.log('security.weak_password_flagged', { user: { id: user.id, email: user.email } });
    }
    if (user.totp_enabled && user.totp_secret) {
      const token = S.randomToken(24);
      mfaChallenges.set(S.sha256(token), { userId: user.id, expires: Date.now() + 5 * 60e3, tries: 0 });
      return { mfaRequired: true, mfaToken: token };
    }
    return finishLogin(user, meta, oldToken);
  }

  function loginMfa(token, { code, recoveryCode } = {}, meta = {}, oldToken) {
    const k = S.sha256(String(token || ''));
    const ch = mfaChallenges.get(k);
    if (!ch || ch.expires < Date.now()) { mfaChallenges.delete(k); return { error: 'The sign-in step expired. Please sign in again.', status: 401 }; }
    const user = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(ch.userId);
    if (!user) { mfaChallenges.delete(k); return { error: 'Invalid sign-in', status: 401 }; }
    let ok = false;
    if (recoveryCode) ok = useRecoveryCode(user.id, recoveryCode);
    else {
      const step = S.verifyTotp(S.decrypt(key, user.totp_secret), code, { lastStep: user.totp_last_step });
      if (step != null) { db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(step, user.id); ok = true; }
    }
    if (!ok) {
      ch.tries += 1;
      logLogin(user.id, user.email, false, recoveryCode ? 'bad-recovery-code' : 'bad-2fa-code', meta);
      if (ch.tries >= 5) {
        mfaChallenges.delete(k);
        db.prepare('UPDATE users SET locked_until = ? WHERE id = ?').run(new Date(Date.now() + LOCK_MS).toISOString(), user.id);
        return { error: 'Too many attempts. Try again in a few minutes.', status: 429 };
      }
      return { error: 'Invalid code', status: 401 };
    }
    mfaChallenges.delete(k);
    if (recoveryCode) audit?.log('security.recovery_code_used', { user: { id: user.id, email: user.email } });
    return finishLogin(user, meta, oldToken);
  }

  function logout(req) {
    if (req.session) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(req.session.sid);
      audit?.log('auth.logout', { req });
    }
    return cookieHeader('', 0);
  }

  function reauthenticate(req, { password, code } = {}) {
    const k = `reauth|${req.user.id}`;
    if (!limiter.hit(k, 10, 15 * 60e3).ok) throw new AuthError('Too many attempts. Try again in a few minutes.', 429);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!S.verifyPassword(password, user.password_hash)) { audit?.log('security.reauth_failed', { req }); throw new AuthError('Incorrect password', 401); }
    if (user.totp_enabled) {
      const step = S.verifyTotp(S.decrypt(key, user.totp_secret), code, { lastStep: user.totp_last_step });
      if (step == null) throw new AuthError('Enter the current code from your authenticator app', 401, { needCode: true });
      db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(step, user.id);
    }
    db.prepare('UPDATE sessions SET reauth_at = ? WHERE id = ?').run(nowIso(), req.session.sid);
    limiter.reset(k);
    return { ok: true };
  }

  // ---------- Passwords ----------
  function setPassword(userId, password, { keepSessionId = null, byUserId = null } = {}) {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) throw new AuthError('User not found', 404);
    const problems = S.passwordProblems(password, { email: user.email, name: user.name });
    if (problems.length) throw new AuthError('Password rejected', 400, { errors: problems });
    if (S.verifyPassword(password, user.password_hash)) throw new AuthError('Password rejected', 400, { errors: ['Choose a password different from the current one.'] });
    db.prepare("UPDATE users SET password_hash = ?, must_change_password = 0, password_changed_at = ?, failed_logins = 0, locked_until = NULL, updated_at = datetime('now') WHERE id = ?")
      .run(S.hashPassword(password), nowIso(), userId);
    // Invalidate every other session of this user and every pending reset link.
    if (keepSessionId) db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, keepSessionId);
    else db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    db.prepare("UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL").run(nowIso(), userId);
    audit?.log('security.password_changed', { user: byUserId ? { id: byUserId } : { id: user.id, email: user.email }, entity: 'user', id: userId });
  }

  function changeOwnPassword(req, { current, next: pw }) {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!limiter.hit(`pwchange|${user.id}`, 10, 15 * 60e3).ok) throw new AuthError('Too many attempts. Try again later.', 429);
    if (!S.verifyPassword(current, user.password_hash)) throw new AuthError('Current password is incorrect', 401);
    setPassword(user.id, pw, { keepSessionId: null });
    // Rotate the current session too, then hand back a fresh one.
    return createSession(user.id, { ip: req.ip, ua: req.get('user-agent') });
  }

  /** One-time link for a password reset or first-time setup. Returns the raw token (shown once, never stored). */
  function createResetToken(userId, { purpose = 'reset', byUserId = null, minutes = 60 } = {}) {
    const token = S.randomToken(32);
    db.prepare("UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL").run(nowIso(), userId);
    db.prepare('INSERT INTO password_resets (user_id, token_hash, purpose, expires_at, created_by) VALUES (?, ?, ?, ?, ?)')
      .run(userId, S.sha256(token), purpose, new Date(Date.now() + minutes * 60e3).toISOString(), byUserId);
    return { token, url: `${config.siteUrl}/admin/#/reset/${token}`, expiresInMinutes: minutes };
  }

  function checkResetToken(token) {
    const row = db.prepare('SELECT r.*, u.email FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash = ?').get(S.sha256(String(token || '')));
    if (!row || row.used_at || Date.parse(row.expires_at) < Date.now()) return null;
    return row;
  }

  function useResetToken(token, password, meta = {}) {
    if (!limiter.hit(`reset-ip|${meta.ip}`, 10, 15 * 60e3).ok) throw new AuthError('Too many attempts. Try again later.', 429);
    const row = checkResetToken(token);
    if (!row) throw new AuthError('This link is invalid, already used or expired. Ask an administrator for a new one.', 400);
    setPassword(row.user_id, password);
    db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(nowIso(), row.id);
    audit?.log('security.password_reset_completed', { user: { id: row.user_id, email: row.email }, details: { purpose: row.purpose } });
    return { ok: true, email: row.email };
  }

  /** Self-service: always answers the same way. Sends an email only when email is configured and the account exists. */
  async function requestReset(email, meta = {}) {
    if (!limiter.hit(`forgot-ip|${meta.ip}`, 5, 60 * 60e3).ok) throw new AuthError('Too many requests. Try again later.', 429);
    const user = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(String(email || '').trim());
    audit?.log('security.password_reset_requested', { user: user ? { id: user.id, email: user.email } : null, details: { email: String(email || '').slice(0, 200), emailConfigured: Boolean(mailer?.configured()) } });
    if (user && mailer?.configured()) {
      const link = createResetToken(user.id, { minutes: 30 });
      await mailer.send({
        to: user.email, subject: 'FMJ Transport administration: password reset',
        text: `A password reset was requested for your FMJ Transport administration account.\n\nOpen this link within 30 minutes to choose a new password (it works once):\n${link.url}\n\nIf you did not request this, ignore this message. Your password has not changed.`,
      }).catch(e => console.error('[fmj] reset email failed:', e.message));
    }
    return { ok: true };
  }

  // ---------- Two-factor authentication ----------
  function beginTotp(userId) {
    const user = db.prepare('SELECT email, totp_enabled FROM users WHERE id = ?').get(userId);
    if (user.totp_enabled) throw new AuthError('Two-factor authentication is already enabled', 409);
    const secret = S.newTotpSecret();
    db.prepare('UPDATE users SET totp_secret = ? WHERE id = ?').run(S.encrypt(key, secret), userId);
    return { secret, uri: S.otpauthUri(secret, user.email) };
  }
  function enableTotp(req, code) {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!user.totp_secret) throw new AuthError('Start the setup first', 400);
    const step = S.verifyTotp(S.decrypt(key, user.totp_secret), code);
    if (step == null) throw new AuthError('The code does not match. Check the time on your phone and try again.', 400);
    db.prepare('UPDATE users SET totp_enabled = 1, totp_last_step = ? WHERE id = ?').run(step, user.id);
    const codes = replaceRecoveryCodes(user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(user.id, req.session.sid);
    audit?.log('security.2fa_enabled', { req });
    return { recoveryCodes: codes };
  }
  function disableTotp(userId, { req, byAdmin = false } = {}) {
    db.prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_last_step = NULL WHERE id = ?').run(userId);
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(userId);
    audit?.log(byAdmin ? 'security.2fa_reset_by_admin' : 'security.2fa_disabled', { req, entity: 'user', id: userId });
  }
  function replaceRecoveryCodes(userId) {
    const codes = S.newRecoveryCodes(10);
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(userId);
    const ins = db.prepare('INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)');
    for (const c of codes) ins.run(userId, S.sha256(S.normaliseRecoveryCode(c)));
    return codes;
  }
  function useRecoveryCode(userId, code) {
    const row = db.prepare('SELECT id FROM recovery_codes WHERE user_id = ? AND code_hash = ? AND used_at IS NULL').get(userId, S.sha256(S.normaliseRecoveryCode(code)));
    if (!row) return false;
    db.prepare('UPDATE recovery_codes SET used_at = ? WHERE id = ?').run(nowIso(), row.id);
    return true;
  }
  const recoveryCodesLeft = userId => db.prepare('SELECT COUNT(*) n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL').get(userId).n;

  // ---------- Sessions & history ----------
  const listSessions = userId => db.prepare('SELECT id, created_at, last_seen_at, expires_at, ip, user_agent FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen_at DESC')
    .all(userId, nowIso()).map(s => ({ ...s, id: s.id.slice(0, 16) }));
  function endSession(userId, idPrefix) {
    if (!/^[0-9a-f]{16}$/.test(String(idPrefix))) throw new AuthError('Invalid session', 400);
    return db.prepare('DELETE FROM sessions WHERE user_id = ? AND substr(id, 1, 16) = ?').run(userId, idPrefix).changes;
  }
  const endAllSessions = (userId, exceptSid = null) => db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, exceptSid || '').changes;
  const loginHistory = ({ userId, limit = 50, offset = 0, failedOnly = false } = {}) => db.prepare(
    `SELECT id, user_id, email, success, reason, ip, user_agent, at FROM login_events WHERE (? IS NULL OR user_id = ?) ${failedOnly ? 'AND success = 0' : ''} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(userId ?? null, userId ?? null, Math.min(Number(limit) || 50, 500), Number(offset) || 0);

  // ---------- Users ----------
  const userCols = 'id, email, name, role, active, must_change_password, totp_enabled, last_login_at, last_login_ip, password_changed_at, locked_until, failed_logins, created_at, updated_at';
  const publicUser = u => u && ({ ...u, active: Boolean(u.active), must_change_password: Boolean(u.must_change_password), totp_enabled: Boolean(u.totp_enabled),
    locked: Boolean(u.locked_until && Date.parse(u.locked_until) > Date.now()), temporary: isTemporaryEmail(u.email), never_signed_in: !u.last_login_at });
  const listUsers = () => db.prepare(`SELECT ${userCols} FROM users ORDER BY role, email`).all().map(publicUser);
  const getUser = id => publicUser(db.prepare(`SELECT ${userCols} FROM users WHERE id = ?`).get(Number(id)));
  const activeAdminCount = () => db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND active = 1").get().n;

  function validateUserInput(input, existing) {
    const errors = [];
    const email = String(input.email ?? existing?.email ?? '').trim().toLowerCase();
    const name = String(input.name ?? existing?.name ?? '').trim();
    const role = String(input.role ?? existing?.role ?? 'editor');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) errors.push('A valid email address is required');
    if (name.length > 100) errors.push('Name must be at most 100 characters');
    if (!ROLES.includes(role)) errors.push('Role must be admin, editor or viewer');
    if (errors.length) throw new AuthError('Validation failed', 400, { errors });
    return { email, name, role };
  }

  /** New accounts never get a password from an administrator: they receive a one-time setup link instead. */
  function createUser(input, byUser) {
    const v = validateUserInput(input);
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(v.email)) throw new AuthError('A user with this email already exists', 409);
    const id = Number(db.prepare("INSERT INTO users (email, name, password_hash, role, created_by) VALUES (?, ?, '!setup-pending', ?, ?)").run(v.email, v.name, v.role, byUser.id).lastInsertRowid);
    const link = createResetToken(id, { purpose: 'setup', byUserId: byUser.id, minutes: 72 * 60 });
    audit?.log('users.create', { user: byUser, entity: 'user', id, details: { email: v.email, role: v.role } });
    return { user: getUser(id), setupLink: link };
  }

  function updateUser(id, input, byUser) {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
    if (!u) throw new AuthError('User not found', 404);
    const v = validateUserInput(input, u);
    const active = input.active === undefined ? Boolean(u.active) : input.active === true;
    if (v.email !== u.email && db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').get(v.email, u.id)) throw new AuthError('A user with this email already exists', 409);
    const losingAdmin = u.role === 'admin' && u.active && (v.role !== 'admin' || !active);
    if (losingAdmin && activeAdminCount() <= 1) throw new AuthError('This is the last active administrator. Add or activate another administrator first.', 409);
    if (u.id === byUser.id && !active) throw new AuthError('You cannot deactivate your own account', 409);
    db.prepare("UPDATE users SET email = ?, name = ?, role = ?, active = ?, updated_at = datetime('now') WHERE id = ?").run(v.email, v.name, v.role, active ? 1 : 0, u.id);
    if (!active || v.role !== u.role) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
    const changes = {};
    for (const k of ['email', 'name', 'role']) if (v[k] !== u[k]) changes[k] = { from: u[k], to: v[k] };
    if (active !== Boolean(u.active)) changes.active = { from: Boolean(u.active), to: active };
    if (changes.role) audit?.log('users.role_change', { user: byUser, entity: 'user', id: u.id, details: changes.role });
    if (changes.active) audit?.log(active ? 'users.activate' : 'users.deactivate', { user: byUser, entity: 'user', id: u.id });
    audit?.log('users.update', { user: byUser, entity: 'user', id: u.id, details: changes });
    return getUser(u.id);
  }

  function deleteUser(id, byUser) {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
    if (!u) throw new AuthError('User not found', 404);
    if (u.id === byUser.id) throw new AuthError('You cannot delete your own account', 409);
    if (u.role === 'admin' && u.active && activeAdminCount() <= 1) throw new AuthError('This is the last active administrator and cannot be deleted.', 409);
    db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
    audit?.log('users.delete', { user: byUser, entity: 'user', id: u.id, details: { email: u.email, role: u.role } });
    return { deleted: true };
  }

  function unlockUser(id, byUser) {
    db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?').run(Number(id));
    audit?.log('users.unlock', { user: byUser, entity: 'user', id });
    return getUser(id);
  }

  return {
    COOKIE, attach, requireAuth, requirePermission, requireRecentAuth, sameOrigin, login, loginMfa, logout, reauthenticate, createSession,
    changeOwnPassword, setPassword, createResetToken, checkResetToken, useResetToken, requestReset,
    beginTotp, enableTotp, disableTotp, replaceRecoveryCodes, recoveryCodesLeft,
    listSessions, endSession, endAllSessions, loginHistory,
    listUsers, getUser, createUser, updateUser, deleteUser, unlockUser, activeAdminCount,
    rolePermissions, saveRolePermissions, securitySettings, limiter, parseToken: req => parseCookies(req.headers.cookie)[COOKIE],
  };
}

const isTemporaryEmail = e => /@(example\.(com|org|net)|test(\.local)?|localhost|mailinator\.com)$/i.test(String(e || ''));

/** Creates a user only when the email does not exist yet. Never overwrites an existing password. */
function ensureUser(db, { email, password, name = '', role = 'admin' }) {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return existing.id;
  return Number(db.prepare('INSERT INTO users (email, name, password_hash, role, password_changed_at) VALUES (?, ?, ?, ?, ?)')
    .run(email, name, hashPassword(password), role, nowIso()).lastInsertRowid);
}

module.exports = { createAuth, hashPassword, verifyPassword, ensureUser, can, ROLE_PERMISSIONS, PERMISSIONS, CONFIGURABLE, ROLES, parseCookies, AuthError, isTemporaryEmail };
