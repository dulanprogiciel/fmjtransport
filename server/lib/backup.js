'use strict';
/**
 * Backups: a consistent SQLite snapshot (VACUUM INTO, safe with WAL) plus all uploaded files (public media and private
 * documents) and the encryption key file, packed as one .tar.gz with a manifest of SHA-256 checksums.
 * Restores are staged and applied at the next start, before the database is opened.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { Readable } = require('node:stream');
const { DatabaseSync } = require('node:sqlite');

const stampNow = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const sha256File = file => new Promise((resolve, reject) => {
  const h = crypto.createHash('sha256');
  fs.createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
});

function walk(dir, base = dir, out = [], skip = () => false) {
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (skip(p)) continue;
    if (f.isDirectory()) walk(p, base, out, skip); else if (f.isFile()) out.push(p);
  }
  return out;
}

// ---------- Minimal tar (ustar) writer / reader ----------
function tarHeader(name, size, mtime = Date.now()) {
  const b = Buffer.alloc(512);
  let n = name, prefix = '';
  if (Buffer.byteLength(n) > 100) {
    const i = n.lastIndexOf('/', 154);
    prefix = n.slice(0, i); n = n.slice(i + 1);
    if (Buffer.byteLength(n) > 100 || Buffer.byteLength(prefix) > 155) throw new Error(`Path too long for backup archive: ${name}`);
  }
  b.write(n, 0, 100, 'utf8');
  b.write('0000644\0', 100); b.write('0000000\0', 108); b.write('0000000\0', 116);
  b.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
  b.write(`${Math.floor(mtime / 1000).toString(8).padStart(11, '0')}\0`, 136);
  b.write('        ', 148); b.write('0', 156); b.write('ustar\0', 257); b.write('00', 263);
  b.write(prefix, 345, 155, 'utf8');
  let sum = 0; for (const x of b) sum += x;
  b.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  return b;
}

async function writeTarGz(outFile, entries) {
  async function* gen() {
    for (const e of entries) {
      const st = fs.statSync(e.abs);
      yield tarHeader(e.name, st.size, st.mtimeMs);
      for await (const chunk of fs.createReadStream(e.abs)) yield chunk;
      const pad = (512 - (st.size % 512)) % 512;
      if (pad) yield Buffer.alloc(pad);
    }
    yield Buffer.alloc(1024);
  }
  await pipeline(Readable.from(gen()), zlib.createGzip({ level: 6 }), fs.createWriteStream(outFile, { mode: 0o600 }));
}

/** Extracts regular files into destDir. Refuses absolute paths and "..". */
async function extractTarGz(file, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const root = path.resolve(destDir);
  let buf = Buffer.alloc(0);
  let cur = null; // { out: fd, remaining, pad }
  const names = [];
  const gunzip = zlib.createGunzip();
  fs.createReadStream(file).pipe(gunzip);
  for await (const chunk of gunzip) {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (cur) {
        if (cur.remaining > 0) {
          const take = Math.min(cur.remaining, buf.length);
          if (!take) break;
          fs.writeSync(cur.fd, buf.subarray(0, take));
          buf = buf.subarray(take); cur.remaining -= take;
          if (cur.remaining > 0) break;
        }
        if (buf.length < cur.pad) break;
        buf = buf.subarray(cur.pad);
        fs.closeSync(cur.fd); cur = null;
        continue;
      }
      if (buf.length < 512) break;
      const h = buf.subarray(0, 512);
      if (h.every(x => x === 0)) { buf = buf.subarray(512); continue; }
      const name = h.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '');
      const prefix = h.subarray(345, 500).toString('utf8').replace(/\0.*$/s, '');
      const size = parseInt(h.subarray(124, 136).toString('latin1').replace(/\0.*$/s, '').trim() || '0', 8);
      const type = String.fromCharCode(h[156] || 48);
      const full = prefix ? `${prefix}/${name}` : name;
      buf = buf.subarray(512);
      if (type !== '0') throw new Error('Unexpected entry type in backup archive');
      const target = path.resolve(root, full);
      if (path.isAbsolute(full) || full.split('/').includes('..') || !target.startsWith(root + path.sep)) throw new Error('Unsafe path in backup archive');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      cur = { fd: fs.openSync(target, 'w', 0o600), remaining: size, pad: (512 - (size % 512)) % 512 };
      names.push(full);
      if (size === 0 && cur.pad === 0) { fs.closeSync(cur.fd); cur = null; }
    }
  }
  if (cur) { fs.closeSync(cur.fd); throw new Error('Backup archive is truncated'); }
  return names;
}

const COUNT_TABLES = ['users', 'media', 'company_events', 'clients', 'content_items', 'submissions', 'site_settings'];

function createBackupService(db, config, { audit, settings, log = () => {} } = {}) {
  const dir = config.backupDir;
  fs.mkdirSync(dir, { recursive: true });
  const DEFAULTS = { schedule: 'daily', hour: 3, keep: 7 };
  const getSettings = () => ({ ...DEFAULTS, ...(settings?.get('backups') || {}) });
  function saveSettings(input, user) {
    const out = { ...getSettings() };
    const errors = [];
    if (input.schedule !== undefined) { if (!['off', 'daily', 'weekly'].includes(input.schedule)) errors.push('Schedule must be off, daily or weekly'); else out.schedule = input.schedule; }
    if (input.hour !== undefined) { const h = Number(input.hour); if (!Number.isInteger(h) || h < 0 || h > 23) errors.push('Hour must be 0 to 23'); else out.hour = h; }
    if (input.keep !== undefined) { const k = Number(input.keep); if (!Number.isInteger(k) || k < 1 || k > 90) errors.push('Keep 1 to 90 automatic backups'); else out.keep = k; }
    if (errors.length) { const e = new Error('Validation failed'); e.status = 400; e.errors = errors; throw e; }
    settings.set('backups', out, user?.id);
    audit?.log('backups.settings', { user, details: out });
    return out;
  }

  let running = null;
  /** Creates a backup archive. Only one runs at a time. */
  async function create({ kind = 'manual', user = null } = {}) {
    if (running) { const e = new Error('A backup is already running. Try again in a moment.'); e.status = 409; throw e; }
    running = (async () => {
      const stamp = stampNow();
      const work = path.join(dir, `.tmp-${stamp}-${crypto.randomBytes(3).toString('hex')}`);
      fs.mkdirSync(work, { recursive: true });
      try {
        const dbCopy = path.join(work, 'fmj.sqlite');
        db.exec(`VACUUM INTO '${dbCopy.replace(/'/g, "''")}'`);
        const entries = [{ name: 'database/fmj.sqlite', abs: dbCopy }];
        const skipTmp = p => p.startsWith(config.tmpDir);
        for (const p of walk(path.join(config.storageDir, 'public'), undefined, [], skipTmp)) entries.push({ name: `storage/${path.relative(config.storageDir, p).split(path.sep).join('/')}`, abs: p });
        for (const p of walk(config.privateDir, undefined, [], skipTmp)) entries.push({ name: `storage/${path.relative(config.storageDir, p).split(path.sep).join('/')}`, abs: p });
        const keyFile = path.join(config.dataDir, 'secret.key');
        if (fs.existsSync(keyFile)) entries.push({ name: 'data/secret.key', abs: keyFile });
        const files = [];
        for (const e of entries) files.push({ path: e.name, bytes: fs.statSync(e.abs).size, sha256: await sha256File(e.abs) });
        const counts = {};
        for (const t of COUNT_TABLES) { try { counts[t] = db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n; } catch { counts[t] = null; } }
        const schema = db.prepare('SELECT id FROM schema_migrations ORDER BY id DESC LIMIT 1').get()?.id || '';
        const manifest = { app: 'fmj-transport', version: config.version, created_at: new Date().toISOString(), kind, schema, counts, files };
        const mf = path.join(work, 'manifest.json');
        fs.writeFileSync(mf, JSON.stringify(manifest, null, 2));
        const name = `fmj-backup-${stamp}-${kind}.tar.gz`;
        const out = path.join(dir, name);
        await writeTarGz(out, [{ name: 'manifest.json', abs: mf }, ...entries]);
        const bytes = fs.statSync(out).size;
        const id = Number(db.prepare('INSERT INTO backups (file, kind, bytes, checksum_sha256, details_json, created_by) VALUES (?, ?, ?, ?, ?, ?)')
          .run(name, kind, bytes, await sha256File(out), JSON.stringify({ counts, files: files.length, schema, version: config.version }), user?.id ?? null).lastInsertRowid);
        audit?.log('backups.create', { user, entity: 'backup', id, details: { kind, bytes, files: files.length } });
        if (kind === 'automatic') applyRetention(user);
        return get(id);
      } catch (e) {
        audit?.log('backups.failed', { user, details: { kind, error: e.message } });
        throw e;
      } finally {
        fs.rmSync(work, { recursive: true, force: true });
      }
    })();
    try { return await running; } finally { running = null; }
  }

  function get(id) {
    const b = db.prepare('SELECT * FROM backups WHERE id = ?').get(Number(id));
    if (!b) return null;
    const abs = path.join(dir, b.file);
    return { ...b, details: JSON.parse(b.details_json || '{}'), details_json: undefined, present: fs.existsSync(abs) };
  }
  const list = () => db.prepare('SELECT id FROM backups ORDER BY id DESC').all().map(r => get(r.id));
  function fileOf(id) {
    const b = get(id);
    if (!b || !/^fmj-backup-[0-9TZ-]+-[a-z-]+\.tar\.gz$/.test(b.file)) return null;
    const abs = path.join(dir, b.file);
    return fs.existsSync(abs) ? { ...b, abs } : null;
  }

  function remove(id, user) {
    const b = fileOf(id) || get(id);
    if (!b) { const e = new Error('Backup not found'); e.status = 404; throw e; }
    if (b.abs) fs.rmSync(b.abs, { force: true });
    db.prepare('DELETE FROM backups WHERE id = ?').run(Number(id));
    audit?.log('backups.delete', { user, entity: 'backup', id });
    return { deleted: true };
  }

  function applyRetention(user) {
    const keep = getSettings().keep;
    const old = db.prepare("SELECT id FROM backups WHERE kind = 'automatic' ORDER BY id DESC LIMIT -1 OFFSET ?").all(keep);
    for (const r of old) remove(r.id, user);
    return old.length;
  }

  /** Restores the archive into an isolated temporary folder and checks it. Nothing live is touched. */
  async function verify(id, user) {
    const b = fileOf(id);
    if (!b) { const e = new Error('Backup file not found'); e.status = 404; throw e; }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fmj-verify-'));
    const result = { ok: false, checked: 0, problems: [], counts: null, integrity: null };
    try {
      await extractTarGz(b.abs, tmp);
      const manifest = JSON.parse(fs.readFileSync(path.join(tmp, 'manifest.json'), 'utf8'));
      for (const f of manifest.files) {
        const p = path.join(tmp, f.path);
        if (!fs.existsSync(p)) { result.problems.push(`missing: ${f.path}`); continue; }
        if (await sha256File(p) !== f.sha256) result.problems.push(`checksum mismatch: ${f.path}`);
        result.checked += 1;
      }
      const vdb = new DatabaseSync(path.join(tmp, 'database', 'fmj.sqlite'), { readOnly: true });
      result.integrity = vdb.prepare('PRAGMA integrity_check').get().integrity_check;
      result.counts = {};
      for (const t of COUNT_TABLES) { try { result.counts[t] = vdb.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n; } catch { result.counts[t] = null; } }
      vdb.close();
      if (result.integrity !== 'ok') result.problems.push(`database integrity: ${result.integrity}`);
      result.ok = result.problems.length === 0;
    } catch (e) {
      result.problems.push(e.message);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    db.prepare('UPDATE backups SET verified_at = ?, verify_result = ? WHERE id = ?').run(new Date().toISOString(), JSON.stringify(result), b.id);
    audit?.log('backups.verify', { user, entity: 'backup', id: b.id, details: { ok: result.ok, problems: result.problems.slice(0, 5) } });
    return result;
  }

  /** Verifies, takes a safety backup of the current state, then stages the restore for the next start. */
  async function stageRestore(id, user) {
    const b = fileOf(id);
    if (!b) { const e = new Error('Backup file not found'); e.status = 404; throw e; }
    const check = await verify(id, user);
    if (!check.ok) { const e = new Error(`The backup failed verification: ${check.problems.slice(0, 3).join('; ')}`); e.status = 422; throw e; }
    await create({ kind: 'pre-restore', user });
    const pending = path.join(config.dataDir, 'restore-pending');
    fs.rmSync(pending, { recursive: true, force: true });
    await extractTarGz(b.abs, pending);
    fs.writeFileSync(path.join(pending, 'RESTORE-REQUESTED'), JSON.stringify({ backup: b.file, by: user?.email || '', at: new Date().toISOString() }));
    audit?.log('backups.restore_staged', { user, entity: 'backup', id: b.id, details: { file: b.file } });
    return { staged: true, restartRequired: true };
  }

  const pendingRestore = () => {
    const f = path.join(config.dataDir, 'restore-pending', 'RESTORE-REQUESTED');
    return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
  };

  // ---------- Automatic schedule (checked every 15 minutes, Toronto time) ----------
  let timer = null;
  function startScheduler() {
    const { torontoWallClock } = require('./timezone');
    const tick = async () => {
      const s = getSettings();
      if (s.schedule === 'off') return;
      const last = db.prepare("SELECT created_at FROM backups WHERE kind = 'automatic' ORDER BY id DESC LIMIT 1").get()?.created_at;
      const hours = s.schedule === 'weekly' ? 7 * 24 : 24;
      const due = !last || Date.now() - Date.parse(last) > (hours - 1) * 3600e3;
      const hourNow = Number(torontoWallClock().slice(11, 13));
      if (due && hourNow >= s.hour) {
        try { await create({ kind: 'automatic' }); log('Automatic backup created.'); } catch (e) { log(`Automatic backup failed: ${e.message}`); }
      }
    };
    timer = setInterval(tick, 15 * 60e3);
    timer.unref();
    setTimeout(tick, 60e3).unref();
  }
  const stopScheduler = () => timer && clearInterval(timer);

  function status() {
    const last = db.prepare('SELECT * FROM backups ORDER BY id DESC LIMIT 1').get();
    const lastOk = db.prepare("SELECT created_at FROM backups WHERE status = 'ok' ORDER BY id DESC LIMIT 1").get()?.created_at || null;
    return { settings: getSettings(), last: last ? get(last.id) : null, lastOk, count: db.prepare('SELECT COUNT(*) n FROM backups').get().n, pendingRestore: pendingRestore(), dir };
  }

  return { create, list, get, fileOf, remove, verify, stageRestore, pendingRestore, getSettings, saveSettings, startScheduler, stopScheduler, status, applyRetention };
}

/**
 * Applies a staged restore. Runs at start-up before the database is opened (or from `npm run restore` with the site stopped).
 * The current database and files are moved to data/pre-restore-<timestamp>/, never deleted.
 */
function applyPendingRestore(config, log = console.log) {
  const pending = path.join(config.dataDir, 'restore-pending');
  if (!fs.existsSync(path.join(pending, 'RESTORE-REQUESTED'))) return false;
  const aside = path.join(config.dataDir, `pre-restore-${stampNow()}`);
  fs.mkdirSync(aside, { recursive: true });
  for (const ext of ['', '-wal', '-shm']) {
    const f = config.dbFile + ext;
    if (fs.existsSync(f)) fs.renameSync(f, path.join(aside, path.basename(f)));
  }
  for (const sub of ['public', 'private']) {
    const cur = path.join(config.storageDir, sub);
    if (fs.existsSync(cur)) fs.renameSync(cur, path.join(aside, `storage-${sub}`));
  }
  fs.copyFileSync(path.join(pending, 'database', 'fmj.sqlite'), config.dbFile);
  for (const sub of ['public', 'private']) {
    const src = path.join(pending, 'storage', sub);
    if (fs.existsSync(src)) fs.cpSync(src, path.join(config.storageDir, sub), { recursive: true });
  }
  const key = path.join(pending, 'data', 'secret.key');
  if (fs.existsSync(key)) {
    const cur = path.join(config.dataDir, 'secret.key');
    if (fs.existsSync(cur)) fs.copyFileSync(cur, path.join(aside, 'secret.key'));
    fs.copyFileSync(key, cur);
  }
  fs.rmSync(pending, { recursive: true, force: true });
  log(`Backup restored. The previous database and files were kept in ${aside}`);
  return aside;
}

module.exports = { createBackupService, applyPendingRestore, extractTarGz, writeTarGz };
