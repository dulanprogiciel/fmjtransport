'use strict';
/** Privacy & cookies, website requests (quotes, applications), backups, audit log and system readiness. */
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

function opsRoutes(ctx) {
  const { auth, privacy, backups, audit, db, config, media, mailer, scanner, content, site, settings } = ctx;
  const r = express.Router();
  const P = auth.requirePermission;
  const recent = auth.requireRecentAuth(10);

  // ---------- Privacy & Cookies ----------
  r.get('/privacy', P('privacy:manage'), (_req, res) => res.json({ consent: privacy.getConsent(), privacy: privacy.getPrivacy(), stats: privacy.consentStats(), activeCategories: privacy.activeCategories() }));
  r.put('/privacy/consent', P('privacy:manage'), (req, res) => res.json(privacy.saveConsent(req.body || {}, req.user)));
  r.post('/privacy/consent/version', P('privacy:manage'), recent, (req, res) => res.json(privacy.bumpConsentVersion(req.body?.version, req.user)));
  r.put('/privacy/settings', P('privacy:manage'), (req, res) => res.json(privacy.savePrivacy(req.body || {}, req.user)));
  r.post('/privacy/purge', P('privacy:manage'), recent, (req, res) => res.json(privacy.purge({ user: req.user })));
  r.get('/privacy/deletions', P('privacy:manage'), (req, res) => res.json({ items: privacy.deletionLog({ limit: req.query.limit, offset: req.query.offset }) }));
  r.post('/privacy/export', P('submissions:manage'), recent, (req, res) => {
    const data = privacy.exportByEmail(req.body?.email, req.user);
    res.set('Content-Disposition', `attachment; filename="fmj-personal-information-${new Date().toISOString().slice(0, 10)}.json"`).json(data);
  });

  // ---------- Website requests (personal information: submissions:read) ----------
  r.get('/requests', P('submissions:read'), (req, res) => res.json(privacy.listSubmissions({ type: req.query.type, status: req.query.status, q: req.query.q, limit: req.query.limit, offset: req.query.offset })));
  r.get('/requests/:id', P('submissions:read'), (req, res) => {
    const s = privacy.getSubmission(req.params.id);
    audit.log('submissions.view', { req, entity: `submission:${s.type}`, id: s.id });
    res.json(s);
  });
  r.put('/requests/:id', P('submissions:manage'), (req, res) => res.json(privacy.updateSubmission(req.params.id, req.body || {}, req.user)));
  r.delete('/requests/:id', P('submissions:manage'), recent, (req, res) => {
    if (req.body?.confirm !== 'DELETE') return res.status(400).json({ error: 'Deleting a request needs explicit confirmation (type DELETE).' });
    res.json(privacy.deleteSubmission(req.params.id, { reason: req.body?.reason, method: req.body?.method === 'request' ? 'request' : 'manual', user: req.user }));
  });
  r.get('/requests/files/:fileId', P('submissions:read'), (req, res) => {
    const f = privacy.filePath(req.params.fileId);
    if (!f) return res.status(404).json({ error: 'File not found' });
    audit.log('submissions.file_download', { req, entity: `submission:${f.type}`, id: f.submission_id, details: { file: f.id } });
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" });
    res.download(f.abs, f.original_name.replace(/[^\w.\- ()]+/g, '_'), { headers: { 'Content-Type': f.mime_type } });
  });

  // ---------- Backups ----------
  r.get('/backups', P('backups:manage'), (_req, res) => res.json({ items: backups.list(), status: backups.status() }));
  r.post('/backups', P('backups:manage'), async (req, res, next) => { try { res.status(201).json(await backups.create({ kind: 'manual', user: req.user })); } catch (e) { next(e); } });
  r.put('/backups/settings', P('backups:manage'), (req, res) => res.json(backups.saveSettings(req.body || {}, req.user)));
  r.post('/backups/:id/verify', P('backups:manage'), async (req, res, next) => { try { res.json(await backups.verify(req.params.id, req.user)); } catch (e) { next(e); } });
  // Confirms a recent password check before the browser navigates to the download (which cannot show a prompt itself).
  r.post('/backups/:id/download-check', P('backups:manage'), recent, (_req, res) => res.json({ ok: true }));
  r.get('/backups/:id/download', P('backups:manage'), recent, (req, res) => {
    const b = backups.fileOf(req.params.id);
    if (!b) return res.status(404).json({ error: 'Backup file not found' });
    audit.log('backups.download', { req, entity: 'backup', id: b.id });
    res.set('Cache-Control', 'no-store').download(b.abs, b.file);
  });
  r.post('/backups/:id/restore', P('backups:manage'), recent, async (req, res, next) => {
    if (req.body?.confirm !== 'RESTORE') return res.status(400).json({ error: 'Restoring needs explicit confirmation (type RESTORE).' });
    try { res.json(await backups.stageRestore(req.params.id, req.user)); } catch (e) { next(e); }
  });
  r.delete('/backups/:id', P('backups:manage'), recent, (req, res) => {
    if (req.body?.confirm !== 'DELETE') return res.status(400).json({ error: 'Deleting a backup needs explicit confirmation (type DELETE).' });
    res.json(backups.remove(req.params.id, req.user));
  });

  // ---------- Audit log (read-only; the table rejects updates and deletes) ----------
  r.get('/audit', P('audit:read'), (req, res) => res.json({ ...audit.list(req.query), actions: audit.actions(), users: db.prepare('SELECT id, email FROM users ORDER BY email').all() }));
  r.get('/audit/export.csv', P('audit:read'), (req, res) => {
    const { items } = audit.list({ ...req.query, limit: 500 });
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    audit.log('audit.export', { req, details: { rows: items.length } });
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="fmj-audit-log.csv"', 'Cache-Control': 'no-store' })
      .send(['at,user,action,entity,entity_id,details,ip', ...items.map(i => [i.at, i.user_email, i.action, i.entity, i.entity_id, JSON.stringify(i.details), i.ip].map(q).join(','))].join('\n'));
  });

  // ---------- System health / production readiness ----------
  r.get('/system/readiness', P('system:read'), async (_req, res) => res.json(await readiness(ctx)));
  r.post('/system/email-test', P('system:read'), recent, async (req, res) => {
    const v = await mailer.verify();
    if (v.ok && req.body?.send === true) await mailer.send({ to: req.user.email, subject: 'FMJ Transport: test email', text: 'This test message confirms that email notifications work.' });
    audit.log('system.email_test', { req, details: { ok: v.ok } });
    res.json(v);
  });
  r.post('/system/media-variants', P('media:upload'), async (_req, res) => res.json(await media.ensureVariants({ limit: 100 })));
  return r;
}

/** Real checks of the running system. Admin-only: never exposed publicly. */
async function readiness(ctx) {
  const { db, config, media, mailer, scanner, privacy, backups, site, settings, content } = ctx;
  const checks = [];
  const add = (group, label, status, detail, fix) => checks.push({ group, label, status, detail, fix });
  // Database
  try {
    const ok = db.prepare('PRAGMA quick_check').get().quick_check === 'ok';
    add('Database', 'Database connection and integrity', ok ? 'ok' : 'fail', ok ? 'SQLite responds and quick_check is ok' : 'quick_check reported problems');
  } catch (e) { add('Database', 'Database connection', 'fail', e.message); }
  const migrations = db.prepare('SELECT id FROM schema_migrations ORDER BY id').all().map(r => r.id);
  const files = fs.readdirSync(path.join(__dirname, '..', 'db', 'migrations')).filter(f => /\.(sql|js)$/.test(f)).sort();
  add('Database', 'Schema version', migrations.length === files.length ? 'ok' : 'fail', `${migrations.length}/${files.length} migrations applied (latest: ${migrations[migrations.length - 1] || 'none'})`);
  add('Database', 'Journal mode', 'ok', `WAL (${db.prepare('PRAGMA journal_mode').get().journal_mode})`);
  // Storage
  const writable = dir => { try { fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, `.write-test-${process.pid}`); fs.writeFileSync(f, 'x'); fs.rmSync(f); return true; } catch { return false; } };
  add('Storage', 'Public media folder writable', writable(config.publicMediaDir) ? 'ok' : 'fail', config.publicMediaDir);
  add('Storage', 'Private documents folder writable', writable(config.privateDir) ? 'ok' : 'fail', config.privateDir);
  add('Storage', 'Private documents are outside the public folder', !config.privateDir.startsWith(config.publicMediaDir) ? 'ok' : 'fail', 'Résumés are stored outside /media and served only through authenticated downloads');
  const a = media.audit();
  add('Storage', 'Media files present on disk', a.missing.length ? 'warn' : 'ok', `${a.total} records, ${a.missing.length} missing`);
  const inRoot = [config.dataDir, config.storageDir].some(d => d.startsWith(config.root + path.sep));
  add('Storage', 'Persistent data location', config.isProd && inRoot ? 'warn' : 'ok', `DATA_DIR=${config.dataDir}, STORAGE_DIR=${config.storageDir}`, config.isProd && inRoot ? 'In production, point DATA_DIR and STORAGE_DIR to a persistent disk outside the application folder.' : '');
  // Backups
  const bs = backups.status();
  const lastAge = bs.lastOk ? (Date.now() - Date.parse(bs.lastOk)) / 3600e3 : null;
  add('Backups', 'Recent backup', lastAge == null ? 'warn' : lastAge > 48 ? 'warn' : 'ok', lastAge == null ? 'No backup yet' : `Last backup ${Math.round(lastAge)} hour(s) ago`, 'Create a backup in Backups, and keep copies off the server.');
  add('Backups', 'Automatic schedule', bs.settings.schedule === 'off' ? 'warn' : 'ok', bs.settings.schedule === 'off' ? 'Off' : `${bs.settings.schedule} at ${bs.settings.hour}:00 (Toronto), keep ${bs.settings.keep}`);
  add('Backups', 'Backup folder writable', writable(config.backupDir) ? 'ok' : 'fail', config.backupDir);
  if (bs.pendingRestore) add('Backups', 'Restore pending', 'warn', `A restore of ${bs.pendingRestore.backup} will be applied at the next restart`);
  // Production configuration
  add('Production', 'Environment', config.isProd ? 'ok' : 'warn', `NODE_ENV=${config.env}`, config.isProd ? '' : 'Set NODE_ENV=production on the production server.');
  add('Production', 'HTTPS website address', config.isHttps ? 'ok' : config.isProd ? 'fail' : 'warn', `SITE_URL=${config.siteUrl}`, 'Set SITE_URL=https://fmj-transport.ca in production.');
  add('Production', 'Secure session cookie', config.cookieSecure ? 'ok' : config.isProd ? 'fail' : 'warn', config.cookieSecure ? 'Secure, HttpOnly, SameSite=Strict (__Host- prefix)' : 'Not marked Secure (fine on http://localhost only)');
  add('Production', 'HSTS', config.hsts ? 'ok' : config.isProd ? 'warn' : 'info', config.hsts ? 'Strict-Transport-Security is sent' : 'Not sent (enabled automatically in production over HTTPS)');
  add('Production', 'Reverse proxy', 'info', `trust proxy = ${JSON.stringify(config.trustProxy)}`, 'Must match the number of proxies in front of the app (usually 1).');
  add('Production', 'Encryption key', config.encryptionKey ? 'ok' : 'info', config.encryptionKey ? 'APP_ENCRYPTION_KEY is set' : 'Using data/secret.key (keep it with your backups)');
  add('Production', 'Application version', 'info', `FMJ Transport ${config.version}, Node.js ${process.version}`);
  const envAdminPw = Boolean(config.admin.password);
  add('Production', 'ADMIN_PASSWORD removed from the environment', envAdminPw && config.isProd ? 'warn' : 'ok', envAdminPw ? 'ADMIN_PASSWORD is still set' : 'Not set', 'Remove ADMIN_PASSWORD from .env after the first administrator exists.');
  // Accounts
  const users = db.prepare('SELECT email, role, active, must_change_password, totp_enabled, last_login_at FROM users').all();
  const admins = users.filter(u => u.role === 'admin' && u.active);
  add('Accounts', 'Active administrators', admins.length ? 'ok' : 'fail', `${admins.length} active administrator(s)`);
  const temp = users.filter(u => u.active && /@(example\.(com|org|net)|test(\.local)?|localhost)$/i.test(u.email));
  add('Accounts', 'Temporary or test accounts', temp.length ? (config.isProd ? 'fail' : 'warn') : 'ok', temp.length ? temp.map(u => u.email).join(', ') : 'None found', 'Deactivate or delete test accounts before launch.');
  const weak = users.filter(u => u.active && u.must_change_password);
  add('Accounts', 'Accounts with a placeholder or weak password', weak.length ? 'warn' : 'ok', weak.length ? `${weak.length} account(s) must change their password at next sign-in` : 'None flagged');
  const no2fa = admins.filter(u => !u.totp_enabled);
  add('Accounts', 'Two-factor authentication for administrators', no2fa.length ? 'warn' : 'ok', no2fa.length ? `${no2fa.length} administrator(s) without 2FA` : 'All administrators use 2FA');
  // Integrations
  add('Integrations', 'Email notifications', mailer.configured() ? 'ok' : 'warn', mailer.configured() ? `SMTP configured (${mailer.info().host})` : 'Not configured: new requests are saved in the admin panel only', 'Set SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM to receive email notifications and password reset emails.');
  add('Integrations', 'AI / chatbot', 'info', 'No chatbot or AI provider is part of this website. Nothing to configure.');
  add('Integrations', 'Malware scanning', scanner.enabled ? 'ok' : 'warn', scanner.enabled ? `${scanner.name}${scanner.required ? ' (required)' : ''}` : 'Not configured: uploads are validated by type and content only', 'Install ClamAV on the server and set MALWARE_SCAN_COMMAND=clamdscan.');
  const consent = privacy.getConsent();
  const active = ['ga4', 'gtm', 'meta'].filter(k => consent.integrations[k].enabled && consent.integrations[k].id);
  add('Integrations', 'Analytics and advertising', 'info', active.length ? `Enabled (loaded only after consent): ${active.join(', ')}` : 'Not configured (no analytics or advertising scripts are loaded)');
  add('Privacy', 'Cookie consent', 'ok', `Policy version ${consent.version}; consent kept ${consent.expiry_months} months; optional categories off until accepted`);
  const p = privacy.getPrivacy();
  add('Privacy', 'Person in charge of personal information', p.officer_name && p.officer_email ? 'ok' : 'warn', p.officer_name ? `${p.officer_name}${p.officer_title ? `, ${p.officer_title}` : ''}` : 'Not named (the privacy policy shows the legal default)', 'Enter the name, title and email in Privacy & Cookies.');
  add('Privacy', 'Retention periods', p.retention_quote_months && p.retention_career_months ? 'ok' : 'warn', `Quotes: ${p.retention_quote_months || 'not set'} months · Applications: ${p.retention_career_months || 'not set'} months`, 'Set approved retention periods in Privacy & Cookies.');
  const legal = content.list('legal');
  const unapproved = legal.filter(l => !l.data.approved);
  add('Privacy', 'Legal pages approved', unapproved.length ? 'warn' : 'ok', unapproved.length ? `Not yet approved: ${unapproved.map(l => l.data.title.en).join(', ')}` : 'All legal pages marked approved', 'Have FMJ Transport (and legal counsel) review and approve each legal page.');
  // SEO
  const idx = site.indexable();
  add('SEO', 'Search engine indexing', idx ? 'ok' : config.isProd ? 'warn' : 'info', idx ? 'Indexing is on (robots.txt allows crawling)' : 'Indexing is off: robots.txt blocks crawling and pages carry noindex', 'Switch indexing on in SEO & Search Visibility once the site is approved for launch on the production domain.');
  try {
    const sc = ctx.seoChecks();
    add('SEO', 'SEO checks', sc.summary.errors ? 'warn' : 'ok', `${sc.summary.errors} error(s), ${sc.summary.warnings} warning(s)`);
  } catch { /* ignore */ }
  const summary = { ok: checks.filter(c => c.status === 'ok').length, warn: checks.filter(c => c.status === 'warn').length, fail: checks.filter(c => c.status === 'fail').length };
  return { checks, summary, generatedAt: new Date().toISOString() };
}

module.exports = { opsRoutes, readiness };
