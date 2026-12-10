'use strict';
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '..');
const VERSION = require('../package.json').version;

function loadEnvFile() {
  const file = path.join(ROOT, '.env');
  if (fs.existsSync(file) && typeof process.loadEnvFile === 'function') process.loadEnvFile(file);
}

const num = (v, d, min = -Infinity, max = Infinity) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v != null ? Math.min(max, Math.max(min, n)) : d; };

/** Express "trust proxy": off locally, one hop (the hosting provider's proxy) by default in production. */
function trustProxy(v, isProd) {
  if (v === undefined || v === '') return isProd ? 1 : false;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^\d+$/.test(v)) return Number(v);
  return v; // e.g. "loopback" or a list of addresses
}

/** Build the runtime configuration. Pass overrides in tests. */
function getConfig(overrides = {}) {
  const env = { ...process.env, ...(overrides.env || {}) };
  const isProd = env.NODE_ENV === 'production';
  const dataDir = path.resolve(ROOT, overrides.dataDir || env.DATA_DIR || 'data');
  const storageDir = path.resolve(ROOT, overrides.storageDir || env.STORAGE_DIR || 'storage');
  const siteUrl = (env.SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const isHttps = siteUrl.startsWith('https://');
  return {
    root: ROOT,
    version: VERSION,
    env: env.NODE_ENV || 'development',
    isProd,
    port: num(env.PORT, 3000, 1, 65535),
    siteUrl,
    isHttps,
    // The approved production address. Search engines may only index when the site runs there, in production, and indexing is switched on in the admin panel.
    canonicalUrl: (env.CANONICAL_URL || 'https://fmj-transport.ca').replace(/\/+$/, ''),
    trustProxy: trustProxy(env.TRUST_PROXY, isProd),
    dataDir,
    storageDir,
    dbFile: overrides.dbFile || path.join(dataDir, 'fmj.sqlite'),
    backupDir: path.resolve(ROOT, env.BACKUP_DIR || path.join(dataDir, 'backups')),
    // Public website media (served at /media). Never put private files here.
    publicMediaDir: path.join(storageDir, 'public', 'media'),
    // Private documents (career applications, resumes). Never served statically.
    privateDir: path.join(storageDir, 'private'),
    tmpDir: path.join(storageDir, 'tmp'),
    sessionTtlHours: num(env.SESSION_TTL_HOURS, 12, 1, 72),
    sessionIdleMinutes: num(env.SESSION_IDLE_MINUTES, 60, 5, 720),
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProd && isHttps,
    hsts: env.HSTS ? env.HSTS === 'true' : isProd && isHttps,
    encryptionKey: env.APP_ENCRYPTION_KEY || '',
    admin: { email: env.ADMIN_EMAIL || '', password: env.ADMIN_PASSWORD || '', name: env.ADMIN_NAME || 'Administrator' },
    uploads: {
      maxImageMb: num(env.UPLOAD_MAX_IMAGE_MB, 15, 1, 100),
      maxVideoMb: num(env.UPLOAD_MAX_VIDEO_MB, 200, 1, 2000),
      maxDocumentMb: num(env.UPLOAD_MAX_DOCUMENT_MB, 20, 1, 200),
      maxResumeMb: num(env.UPLOAD_MAX_RESUME_MB, 10, 1, 50),
    },
    smtp: {
      host: env.SMTP_HOST || '', port: num(env.SMTP_PORT, 587, 1, 65535), secure: env.SMTP_SECURE === 'true',
      user: env.SMTP_USER || '', pass: env.SMTP_PASS || '', from: env.MAIL_FROM || '',
    },
    malwareScan: { command: env.MALWARE_SCAN_COMMAND || '', required: env.MALWARE_SCAN_REQUIRED === 'true' },
    timezone: 'America/Toronto',
    seedDemoContent: overrides.seedDemoContent ?? env.SEED_INITIAL_CONTENT !== 'false',
    backgroundJobs: overrides.backgroundJobs ?? env.NODE_ENV !== 'test',
  };
}

module.exports = { getConfig, loadEnvFile, ROOT, VERSION };
