'use strict';
/** Security primitives: password policy and hashing, TOTP, encryption at rest, rate limiting, log redaction. */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// ---------- Passwords ----------
// Known placeholder / example credentials that must never stay active (from .env examples, docs and common defaults).
const PLACEHOLDER_PASSWORDS = [
  'change-me-to-a-long-unique-password', 'change-me', 'changeme', 'changeme123', 'change-me-please', 'password', 'password123', 'password1234',
  'admin', 'admin123', 'admin1234', 'administrator', 'admin-password-123', 'fmjtransport', 'fmj-transport', 'fmjtransport123', 'letmein', 'welcome123',
  'qwerty123456', '123456789012', '000000000000', 'motdepasse', 'motdepasse123',
];
const COMMON = new Set(PLACEHOLDER_PASSWORDS.concat(['iloveyou1234', 'passw0rd1234', 'password12345', '1234567890ab', 'qwertyuiop12']));

/** Returns a list of problems (empty = acceptable). Long passphrases are encouraged: spaces and any characters allowed. */
function passwordProblems(pw, { email = '', name = '' } = {}) {
  const p = String(pw ?? '');
  const out = [];
  if (p.length < 12) out.push('Password must be at least 12 characters (a passphrase of several words is recommended).');
  if (p.length > 256) out.push('Password must be at most 256 characters.');
  const low = p.toLowerCase();
  if (COMMON.has(low)) out.push('This password is a known default or very common password.');
  if (/^(.)\1+$/.test(p)) out.push('Password cannot be a single repeated character.');
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length >= 4 && low.includes(local)) out.push('Password must not contain your email address.');
  if (name && name.length >= 4 && low.includes(String(name).toLowerCase())) out.push('Password must not contain your name.');
  return out;
}
const isPlaceholderPassword = pw => COMMON.has(String(pw ?? '').toLowerCase());

const SCRYPT_DEFAULT_N = 131072; // 2^17, r=8, p=1: OWASP Password Storage Cheat Sheet recommendation for scrypt
function scryptParams() {
  const n = Number(process.env.SCRYPT_N);
  return { N: Number.isInteger(n) && n >= 16384 && (n & (n - 1)) === 0 ? n : SCRYPT_DEFAULT_N, r: 8, p: 1 };
}

/** Format: scrypt$<N>$<r>$<p>$<salt>$<hash>. The legacy V2/V3 format scrypt$<salt>$<hash> (N=16384) is still verified. */
function hashPassword(password) {
  const { N, r, p } = scryptParams();
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64, { N, r, p, maxmem: 256 * N * r + 1024 * 1024 });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function parseHash(stored) {
  const parts = String(stored || '').split('$');
  if (parts[0] !== 'scrypt') return null;
  if (parts.length === 3) return { N: 16384, r: 8, p: 1, salt: parts[1], hash: parts[2], legacy: true };
  if (parts.length === 6) return { N: Number(parts[1]), r: Number(parts[2]), p: Number(parts[3]), salt: parts[4], hash: parts[5], legacy: false };
  return null;
}

function verifyPassword(password, stored) {
  const h = parseHash(stored);
  if (!h || !h.salt || !h.hash || !Number.isInteger(h.N)) return false;
  const expected = Buffer.from(h.hash, 'base64');
  const actual = crypto.scryptSync(String(password ?? ''), Buffer.from(h.salt, 'base64'), expected.length, { N: h.N, r: h.r, p: h.p, maxmem: 256 * h.N * h.r + 1024 * 1024 });
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/** True when a stored hash uses weaker parameters than the current policy (upgraded transparently at next sign-in). */
function needsRehash(stored) {
  const h = parseHash(stored);
  return !h || h.legacy || h.N < scryptParams().N;
}

// A fixed hash used to spend the same time when an account does not exist (prevents user enumeration by timing).
let dummyHash = null;
function burnTime(password) { dummyHash = dummyHash || hashPassword('timing-equaliser-not-a-real-password'); verifyPassword(password, dummyHash); }

const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------- Encryption at rest (TOTP secrets) ----------
/** 32-byte key from APP_ENCRYPTION_KEY (base64/hex) or a key file generated once in DATA_DIR (kept out of the database). */
function loadKey(dataDir, envKey) {
  if (envKey) {
    const buf = /^[0-9a-f]{64}$/i.test(envKey) ? Buffer.from(envKey, 'hex') : Buffer.from(envKey, 'base64');
    if (buf.length !== 32) throw new Error('APP_ENCRYPTION_KEY must be 32 bytes (64 hex characters or base64)');
    return buf;
  }
  const file = path.join(dataDir, 'secret.key');
  if (!fs.existsSync(file)) {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, crypto.randomBytes(32).toString('base64'), { mode: 0o600 });
  }
  const buf = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'base64');
  if (buf.length !== 32) throw new Error(`Invalid key file ${file}`);
  return buf;
}
function encrypt(key, plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `v1.${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${data.toString('base64')}`;
}
function decrypt(key, blob) {
  const [v, iv, tag, data] = String(blob || '').split('.');
  if (v !== 'v1') throw new Error('Unknown encryption format');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
}
/** HMAC with a purpose label (form timing tokens, etc.). */
const hmac = (key, purpose, value) => crypto.createHmac('sha256', key).update(`${purpose}:${value}`).digest('base64url');

// ---------- TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(s) {
  const clean = String(s).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
const newTotpSecret = () => base32Encode(crypto.randomBytes(20));
function totpAt(secret, step) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const off = mac[mac.length - 1] & 15;
  const code = ((mac.readUInt32BE(off) & 0x7fffffff) % 1e6).toString().padStart(6, '0');
  return code;
}
/** Returns the matched time step (to block replay) or null. Accepts one step of clock drift. */
function verifyTotp(secret, code, { now = Date.now(), lastStep = null } = {}) {
  const c = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const step = Math.floor(now / 30000);
  for (const s of [step, step - 1, step + 1]) {
    if (lastStep != null && s <= lastStep) continue;
    if (safeEqual(totpAt(secret, s), c)) return s;
  }
  return null;
}
const otpauthUri = (secret, account, issuer = 'FMJ Transport') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
function newRecoveryCodes(n = 10) {
  return Array.from({ length: n }, () => {
    const raw = base32Encode(crypto.randomBytes(7)).slice(0, 10).toLowerCase();
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}
const normaliseRecoveryCode = c => String(c || '').toLowerCase().replace(/[^a-z2-7]/g, '');

// ---------- Rate limiting (in memory, per process) ----------
class RateLimiter {
  constructor() { this.hits = new Map(); setInterval(() => this.sweep(), 60e3).unref(); }
  /** Returns { ok, retryAfter } and records the hit. */
  hit(key, limit, windowMs) {
    const now = Date.now();
    const arr = (this.hits.get(key) || []).filter(t => now - t < windowMs);
    if (arr.length >= limit) { this.hits.set(key, arr); return { ok: false, retryAfter: Math.ceil((windowMs - (now - arr[0])) / 1000) }; }
    arr.push(now); this.hits.set(key, arr);
    return { ok: true, retryAfter: 0 };
  }
  reset(key) { this.hits.delete(key); }
  sweep() { const now = Date.now(); for (const [k, arr] of this.hits) if (!arr.some(t => now - t < 3600e3)) this.hits.delete(k); }
}

/** Express middleware factory: limit by client IP (and an optional extra key). */
function rateLimit(limiter, { name, limit, windowMs, key = () => '', message = 'Too many requests. Please wait a moment and try again.' }) {
  return (req, res, next) => {
    const r = limiter.hit(`${name}|${req.ip}|${key(req)}`, limit, windowMs);
    if (r.ok) return next();
    res.set('Retry-After', String(r.retryAfter));
    if (req.accepts(['json', 'html']) === 'html' && !req.path.startsWith('/api/')) return res.status(429).type('text/plain').send(message);
    return res.status(429).json({ error: message, retryAfter: r.retryAfter });
  };
}

// ---------- Privacy helpers ----------
/** Truncates an IP address for logs (IPv4 /24, IPv6 /48) so it is useful for abuse review without identifying a household precisely. */
function truncateIp(ip) {
  const s = String(ip || '').replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return s.replace(/\.\d+$/, '.0');
  if (s.includes(':')) return `${s.split(':').slice(0, 3).join(':')}::`;
  return '';
}
const SENSITIVE_KEYS = /pass(word)?|secret|token|code|otp|totp|recovery|authorization|cookie|csrf|api[-_]?key|smtp_pass/i;
/** Deep-copies an object replacing sensitive values (used before writing audit details or logs). */
function redact(v, depth = 0) {
  if (depth > 5) return '[…]';
  if (Array.isArray(v)) return v.slice(0, 50).map(x => redact(x, depth + 1));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = SENSITIVE_KEYS.test(k) ? '[redacted]' : redact(x, depth + 1);
    return out;
  }
  if (typeof v === 'string' && v.length > 500) return `${v.slice(0, 500)}…`;
  return v;
}
const userAgentShort = ua => String(ua || '').slice(0, 180);

module.exports = {
  PLACEHOLDER_PASSWORDS, passwordProblems, isPlaceholderPassword, hashPassword, verifyPassword, needsRehash, burnTime, scryptParams,
  sha256, randomToken, safeEqual, loadKey, encrypt, decrypt, hmac,
  base32Encode, base32Decode, newTotpSecret, totpAt, verifyTotp, otpauthUri, newRecoveryCodes, normaliseRecoveryCode,
  RateLimiter, rateLimit, truncateIp, redact, userAgentShort,
};
