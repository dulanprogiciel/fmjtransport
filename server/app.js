'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const compression = require('compression');
const { getConfig } = require('./config');
const { openDatabase } = require('./db');
const { seed } = require('./db/seed');
const { createAuth } = require('./lib/auth');
const { createAuditService } = require('./lib/audit');
const { createSeasonalService } = require('./lib/seasonal');
const { createMediaService } = require('./lib/media');
const { createEventService } = require('./lib/events');
const { createSettingsService } = require('./lib/settings');
const { createClientService } = require('./lib/clients');
const { createUiTextService } = require('./lib/ui-text');
const { createContentService } = require('./lib/content');
const { createPrivacyService } = require('./lib/privacy');
const { createBackupService, applyPendingRestore } = require('./lib/backup');
const { createMailer } = require('./lib/mailer');
const { createScanner } = require('./lib/scanner');
const { createSite } = require('./lib/site');
const { loadKey, redact } = require('./lib/security');
const { publicRoutes } = require('./routes/public');
const { publicApi } = require('./routes/api-public');
const { adminApi } = require('./routes/api-admin');

/** Content-Security-Policy. Third-party sources are added only for integrations an administrator switched on. */
function buildCsp(config, src, { admin = false } = {}) {
  const list = a => [...new Set(a)].join(' ');
  return [
    "default-src 'self'",
    `script-src ${list(["'self'", ...(admin ? [] : src.script)])}`,
    // 'unsafe-inline' for styles only: the approved design uses style attributes (animation delays, theme variables). Scripts never run inline.
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    `img-src ${list(["'self'", 'data:', 'blob:', ...(admin ? [] : src.img)])}`,
    "media-src 'self'",
    `connect-src ${list(["'self'", ...(admin ? [] : src.connect)])}`,
    `frame-src ${list(["'self'", ...(admin ? [] : src.frame)])}`,
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "manifest-src 'self'",
    "worker-src 'self'",
    ...(config.isProd && config.isHttps ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

function createApp(overrides = {}) {
  const config = getConfig(overrides);
  const log = overrides.log || (m => console.log(`[fmj] ${m}`));
  for (const d of [config.publicMediaDir, config.privateDir, config.tmpDir, config.dataDir]) fs.mkdirSync(d, { recursive: true });

  // A restore staged from the admin panel is applied before the database is opened. Current files are moved aside, never deleted.
  if (applyPendingRestore(config, log)) log('A staged backup was restored. The previous data was kept in data/pre-restore-*.');

  const db = openDatabase(config.dbFile, { log, backupDir: config.backupDir });
  const key = loadKey(config.dataDir, config.encryptionKey);
  const audit = createAuditService(db);
  const settings = createSettingsService(db);
  const mailer = createMailer(config);
  const scanner = createScanner(config);
  const seasonal = createSeasonalService(db);
  const media = createMediaService(db, config, { scanner, log });
  const events = createEventService(db, media);
  const clients = createClientService(db, media, settings);
  const content = createContentService(db, { media, settings, audit });
  const uiText = createUiTextService(settings, { audit });
  uiText.load();
  const privacy = createPrivacyService(db, config, { settings, audit, scanner, mailer, content });
  const auth = createAuth(db, config, { audit, settings, key, mailer });
  const backups = createBackupService(db, config, { audit, settings, log });
  seed({ db, config, seasonal, events, settings, clients, content, log });

  // Built, minified assets when available in production; source files otherwise.
  const distPublic = path.join(config.root, 'dist', 'public');
  const publicDir = config.isProd && fs.existsSync(distPublic) ? distPublic : path.join(config.root, 'public');
  const adminDir = config.isProd && fs.existsSync(path.join(config.root, 'dist', 'admin')) ? path.join(config.root, 'dist', 'admin') : path.join(config.root, 'admin');
  const manifestFile = path.join(publicDir, 'asset-manifest.json');
  const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : {};
  const devVersion = crypto.randomBytes(4).toString('hex');
  const asset = p => `${p}?v=${manifest[p] || devVersion}`;

  const ctx = { config, db, auth, audit, seasonal, media, events, settings, clients, content, uiText, privacy, backups, mailer, scanner, key, asset, log };
  ctx.site = createSite(ctx);
  ctx.publicRouter = publicRoutes(ctx);

  // CSP is rebuilt only when integration settings change.
  let cspCache = { sig: '', site: '', admin: '' };
  const cspFor = isAdmin => {
    const src = privacy.cspSources();
    const sig = JSON.stringify(src);
    if (sig !== cspCache.sig) cspCache = { sig, site: buildCsp(config, src), admin: buildCsp(config, src, { admin: true }) };
    return isAdmin ? cspCache.admin : cspCache.site;
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.locals.log = log;

  app.use((req, res, next) => {
    const isAdmin = req.path.startsWith('/admin') || req.path.startsWith('/api/admin');
    res.set({
      'Content-Security-Policy': cspFor(isAdmin),
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=(), browsing-topics=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Permitted-Cross-Domain-Policies': 'none',
    });
    if (config.hsts) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    // Development, staging and preview addresses are never indexed.
    if (isAdmin || !ctx.site.indexable()) res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  });
  app.use(compression());
  app.use(auth.attach);

  app.get('/healthz', (_req, res) => res.set('Cache-Control', 'no-store').json({ ok: true }));
  app.use('/api/public', publicApi(ctx));
  app.use('/api/admin', adminApi(ctx));

  // Public media uploads. Private storage (applications, résumés) is never mounted.
  app.use('/media', express.static(config.publicMediaDir, {
    maxAge: '30d', immutable: true, index: false, dotfiles: 'deny', redirect: false,
    setHeaders: (res, file) => {
      res.set('X-Content-Type-Options', 'nosniff');
      // Uploaded SVG logos can never run scripts, even when opened directly.
      if (file.endsWith('.svg')) res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
      // Documents download instead of opening inside the site, and run sandboxed if a browser renders them.
      if (/\.(pdf|docx|txt)$/i.test(file)) res.set({ 'Content-Disposition': `attachment; filename="${path.basename(file).replace(/[^\w.-]/g, '_')}"`, 'Content-Security-Policy': "default-src 'none'; sandbox" });
    },
  }));
  app.use('/admin', (_req, res, next) => { res.set('Cache-Control', 'no-cache'); next(); }, express.static(adminDir, { index: 'index.html', redirect: true }));
  app.use('/fonts', express.static(path.join(publicDir, 'fonts'), { maxAge: '365d', immutable: true, index: false }));
  // Versioned assets (?v=) can be cached for a long time; everything else for a short time.
  app.use(express.static(publicDir, {
    index: false, dotfiles: 'ignore', redirect: false,
    setHeaders: (res, _file, stat) => {
      const versioned = res.req?.query?.v;
      res.set('Cache-Control', config.isProd ? (versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=86400') : 'no-cache');
      void stat;
    },
  }));
  app.use(ctx.publicRouter);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((req, res) => ctx.publicRouter.notFound(req, res));

  // Errors: details are logged (with secrets redacted); visitors only ever see a short, safe message.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    const wantsJson = req.path.startsWith('/api/') || req.xhr || req.get('x-requested-with') === 'fetch' || req.accepts(['html', 'json']) === 'json';
    let status = err.status || err.statusCode || 500;
    let message = err.message;
    if (err instanceof require('multer').MulterError) {
      status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : 'The upload could not be processed';
    } else if (err.type === 'entity.parse.failed') { status = 400; message = 'Invalid JSON'; }
    else if (err.type === 'entity.too.large') { status = 413; message = 'Request is too large'; }
    if (status >= 500) {
      const body = req.body && typeof req.body === 'object' ? redact(req.body) : undefined;
      log(`Error on ${req.method} ${req.path}: ${config.isProd ? err.message : err.stack || err}${body ? ` body=${JSON.stringify(body).slice(0, 500)}` : ''}`);
      message = 'Server error';
    }
    if (res.headersSent) return res.end();
    if (!wantsJson) return res.status(status).type('text/plain').send(status >= 500 ? 'Server error. Please try again later.' : message);
    res.status(status).json({ error: message, ...(err.errors && status < 500 ? { errors: err.errors } : {}), ...(err.usage && status < 500 ? { usage: err.usage } : {}), ...(err.reauth ? { reauth: true } : {}) });
  });

  // ---------- Background jobs (off in tests) ----------
  const timers = [];
  if (config.backgroundJobs) {
    backups.startScheduler();
    const daily = () => { try { const out = privacy.purge(); if (Object.values(out).some(Boolean)) log(`Retention clean-up: ${JSON.stringify(out)}`); } catch (e) { log(`Retention clean-up failed: ${e.message}`); } };
    timers.push(setTimeout(daily, 60e3).unref(), setInterval(daily, 24 * 3600e3).unref());
    timers.push(setTimeout(() => media.ensureVariants({ limit: 200 }).then(o => o.done && log(`Created responsive versions of ${o.done} images.`)).catch(e => log(`Image variants: ${e.message}`)), 5e3).unref());
  }

  app.locals.ctx = ctx;
  app.locals.close = () => {
    for (const t of timers) { clearTimeout(t); clearInterval(t); }
    backups.stopScheduler();
    db.close();
  };
  return app;
}

module.exports = { createApp, buildCsp };
