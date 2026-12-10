'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

function openDatabase(file, { log = () => {} } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const existed = fs.existsSync(file) && fs.statSync(file).size > 0;
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db, { file: existed ? file : null, log });
  return db;
}

const pendingMigrations = db => {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  const done = new Set(db.prepare('SELECT id FROM schema_migrations').all().map(r => r.id));
  return fs.readdirSync(MIGRATIONS_DIR).filter(f => /\.(sql|js)$/.test(f)).sort().filter(f => !done.has(f));
};

/** Consistent snapshot of the live database (safe while it is open). Returns the backup path. */
function backupDatabase(db, file, label = 'manual') {
  const dir = path.join(path.dirname(file), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const out = path.join(dir, `${path.basename(file, '.sqlite')}-${stamp}-${label}.sqlite`);
  db.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
  return out;
}

/**
 * Apply every migration in migrations/ once, in name order (.sql or .js with up(db, log)).
 * Existing data is never dropped. An existing database is backed up before any pending migration runs.
 */
function migrate(db, { file = null, log = () => {} } = {}) {
  const pending = pendingMigrations(db);
  if (!pending.length) return;
  if (file && db.prepare('SELECT COUNT(*) n FROM schema_migrations').get().n > 0) {
    const out = backupDatabase(db, file, `before-${pending[0].replace(/\.(sql|js)$/, '')}`);
    log(`Database backed up to ${out} before applying ${pending.length} migration(s).`);
  }
  for (const f of pending) {
    const full = path.join(MIGRATIONS_DIR, f);
    tx(db, () => {
      if (f.endsWith('.sql')) db.exec(fs.readFileSync(full, 'utf8'));
      else require(full).up(db, log);
      db.prepare('INSERT INTO schema_migrations (id) VALUES (?)').run(f);
    });
  }
}

/** Run fn in a transaction. Nested calls use savepoints. */
function tx(db, fn) {
  const depth = db.__txDepth || 0;
  const sp = `sp${depth}`;
  db.exec(depth ? `SAVEPOINT ${sp}` : 'BEGIN');
  db.__txDepth = depth + 1;
  try {
    const r = fn();
    db.exec(depth ? `RELEASE ${sp}` : 'COMMIT');
    return r;
  } catch (e) {
    db.exec(depth ? `ROLLBACK TO ${sp}; RELEASE ${sp}` : 'ROLLBACK');
    throw e;
  } finally {
    db.__txDepth = depth;
  }
}

module.exports = { openDatabase, migrate, backupDatabase, tx };
