'use strict';
/** Sign-in, account security (password, 2FA, sessions), user management and security settings. */
const express = require('express');
const QRCode = require('qrcode');
const { PERMISSIONS, CONFIGURABLE, ROLES } = require('../lib/auth');
const { passwordProblems, PLACEHOLDER_PASSWORDS } = require('../lib/security');

const meta = req => ({ ip: req.ip, ua: req.get('user-agent') });

/** Routes that work without a session (mounted before requireAuth). */
function publicAuthRoutes({ auth, audit }) {
  const r = express.Router();
  const json = express.json({ limit: '10kb' });

  r.post('/auth/login', json, (req, res) => {
    if (!auth.sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin request refused' });
    const out = auth.login(req.body?.email, req.body?.password, meta(req), auth.parseToken(req));
    if (out.error) return res.status(out.status).json({ error: out.error });
    if (out.mfaRequired) return res.json({ mfaRequired: true, mfaToken: out.mfaToken });
    res.set('Set-Cookie', out.cookie).json({ user: out.user, csrfToken: out.csrf });
  });

  r.post('/auth/mfa', json, (req, res) => {
    if (!auth.sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin request refused' });
    const out = auth.loginMfa(req.body?.mfaToken, { code: req.body?.code, recoveryCode: req.body?.recoveryCode }, meta(req), auth.parseToken(req));
    if (out.error) return res.status(out.status).json({ error: out.error });
    res.set('Set-Cookie', out.cookie).json({ user: out.user, csrfToken: out.csrf });
  });

  // Session probe: 200 with user null when signed out, so the admin app can show the sign-in form quietly.
  r.get('/auth/me', (req, res) => res.json(req.user
    ? { user: req.user, csrfToken: req.session.csrf, permissions: req.user.permissions, gate: req.user.mustChangePassword ? 'password' : req.user.mustEnroll2fa ? '2fa' : null }
    : { user: null }));

  r.post('/auth/forgot', json, async (req, res, next) => {
    try { res.json(await auth.requestReset(req.body?.email, meta(req))); } catch (e) { next(e); }
  });
  r.get('/auth/reset/:token', (req, res) => {
    const row = auth.checkResetToken(req.params.token);
    res.json(row ? { valid: true, email: row.email, purpose: row.purpose } : { valid: false });
  });
  r.post('/auth/reset', json, (req, res) => {
    if (!auth.sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin request refused' });
    res.json(auth.useResetToken(req.body?.token, req.body?.password, meta(req)));
  });
  r.post('/auth/password-check', json, (req, res) => res.json({ problems: passwordProblems(req.body?.password, { email: req.body?.email || '' }) }));
  return r;
}

/** Routes for signed-in users (mounted after requireAuth). */
function accountRoutes({ auth, audit, db }) {
  const r = express.Router();
  const P = auth.requirePermission;
  const recent = auth.requireRecentAuth(10);

  r.post('/auth/logout', (req, res) => res.set('Set-Cookie', auth.logout(req)).json({ ok: true }));
  r.post('/auth/reauth', (req, res) => res.json(auth.reauthenticate(req, req.body || {})));

  // ---------- My account ----------
  r.get('/account', (req, res) => {
    const u = auth.getUser(req.user.id);
    const prev = db.prepare('SELECT at, ip FROM login_events WHERE user_id = ? AND success = 1 ORDER BY id DESC LIMIT 1 OFFSET 1').get(req.user.id);
    const failedSince = db.prepare('SELECT COUNT(*) n FROM login_events WHERE user_id = ? AND success = 0 AND at > ?').get(req.user.id, prev?.at || '').n;
    res.json({ user: u, previousLogin: prev || null, failedSinceLastLogin: failedSince, recoveryCodesLeft: auth.recoveryCodesLeft(req.user.id), sessions: auth.listSessions(req.user.id).map(s => ({ ...s, current: req.session.sid.startsWith(s.id) })) });
  });
  r.put('/account/password', (req, res) => {
    const s = auth.changeOwnPassword(req, { current: req.body?.current, next: req.body?.next });
    res.set('Set-Cookie', s.cookie).json({ ok: true, csrfToken: s.csrf });
  });
  r.post('/account/2fa/setup', async (req, res) => {
    const s = auth.beginTotp(req.user.id);
    const qr = await QRCode.toString(s.uri, { type: 'svg', margin: 1, width: 200, errorCorrectionLevel: 'M' });
    res.json({ secret: s.secret, uri: s.uri, qrSvg: qr });
  });
  r.post('/account/2fa/enable', (req, res) => res.json(auth.enableTotp(req, req.body?.code)));
  r.post('/account/2fa/disable', recent, (req, res) => { auth.disableTotp(req.user.id, { req }); res.json({ ok: true }); });
  r.post('/account/2fa/recovery-codes', recent, (req, res) => { const codes = auth.replaceRecoveryCodes(req.user.id); audit.log('security.recovery_codes_regenerated', { req }); res.json({ recoveryCodes: codes }); });
  r.get('/account/sessions', (req, res) => res.json({ items: auth.listSessions(req.user.id).map(s => ({ ...s, current: req.session.sid.startsWith(s.id) })) }));
  r.delete('/account/sessions/:id', (req, res) => { const n = auth.endSession(req.user.id, req.params.id); audit.log('security.session_ended', { req }); res.json({ ended: n }); });
  r.post('/account/sessions/end-others', (req, res) => { const n = auth.endAllSessions(req.user.id, req.session.sid); audit.log('security.sessions_ended', { req, details: { count: n } }); res.json({ ended: n }); });
  r.get('/account/logins', (req, res) => res.json({ items: auth.loginHistory({ userId: req.user.id, limit: 30 }) }));

  // ---------- Users & roles (administrators) ----------
  r.get('/users', P('users:manage'), (_req, res) => res.json({ items: auth.listUsers(), roles: ROLES, permissions: PERMISSIONS, rolePermissions: auth.rolePermissions(), configurable: CONFIGURABLE }));
  r.post('/users', P('users:manage'), recent, (req, res) => res.status(201).json(auth.createUser(req.body || {}, req.user)));
  r.get('/users/:id', P('users:manage'), (req, res) => {
    const u = auth.getUser(req.params.id);
    if (!u) return res.status(404).json({ error: 'User not found' });
    res.json({ user: u, sessions: auth.listSessions(u.id), logins: auth.loginHistory({ userId: u.id, limit: 30 }) });
  });
  r.put('/users/:id', P('users:manage'), recent, (req, res) => res.json(auth.updateUser(req.params.id, req.body || {}, req.user)));
  r.delete('/users/:id', P('users:manage'), recent, (req, res) => {
    if (req.body?.confirm !== 'DELETE') return res.status(400).json({ error: 'Deleting a user needs explicit confirmation (type DELETE). Consider deactivating instead.' });
    res.json(auth.deleteUser(req.params.id, req.user));
  });
  r.post('/users/:id/reset', P('users:manage'), recent, (req, res) => {
    const u = auth.getUser(req.params.id);
    if (!u) return res.status(404).json({ error: 'User not found' });
    const link = auth.createResetToken(u.id, { byUserId: req.user.id, minutes: 60 });
    audit.log('users.password_reset_link', { req, entity: 'user', id: u.id });
    res.json({ resetLink: link });
  });
  r.post('/users/:id/unlock', P('users:manage'), (req, res) => res.json(auth.unlockUser(req.params.id, req.user)));
  r.post('/users/:id/end-sessions', P('users:manage'), (req, res) => { const n = auth.endAllSessions(Number(req.params.id)); audit.log('users.sessions_ended', { req, entity: 'user', id: req.params.id, details: { count: n } }); res.json({ ended: n }); });
  r.post('/users/:id/reset-2fa', P('users:manage'), recent, (req, res) => { auth.disableTotp(Number(req.params.id), { req, byAdmin: true }); res.json({ ok: true }); });

  // ---------- Security settings ----------
  r.get('/security', P('security:manage'), (_req, res) => res.json({
    settings: auth.securitySettings(), rolePermissions: auth.rolePermissions(), permissions: PERMISSIONS, configurable: CONFIGURABLE,
    placeholderPasswordsChecked: PLACEHOLDER_PASSWORDS.length,
  }));
  r.put('/security', P('security:manage'), recent, (req, res) => {
    const { settings } = req.app.locals.ctx;
    const out = { ...auth.securitySettings(), require2faForAdmins: req.body?.require2faForAdmins === true };
    settings.set('security', out, req.user.id);
    audit.log('security.settings', { req, details: out });
    res.json(out);
  });
  r.put('/security/roles', P('security:manage'), recent, (req, res) => {
    const out = auth.saveRolePermissions(req.body || {}, req.user.id);
    audit.log('security.role_permissions', { req, details: req.body });
    res.json(out);
  });
  r.get('/security/logins', P('audit:read'), (req, res) => res.json({ items: auth.loginHistory({ limit: req.query.limit || 100, offset: req.query.offset, failedOnly: req.query.failed === '1' }) }));
  return r;
}

module.exports = { publicAuthRoutes, accountRoutes };
