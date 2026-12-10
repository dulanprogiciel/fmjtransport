'use strict';
// Restores a backup file. STOP THE WEBSITE FIRST.
// Usage: npm run restore -- path/to/fmj-backup-....tar.gz
// The archive is verified on an isolated copy, then the current database and files are moved to data/pre-restore-<time>/ (never deleted)
// and the backup is put in place. Start the website again afterwards.
require('../server/config').loadEnvFile();
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { getConfig } = require('../server/config');
const { extractTarGz, applyPendingRestore } = require('../server/lib/backup');

const file = process.argv[2];
if (!file || !fs.existsSync(file)) { console.error('Usage: npm run restore -- path/to/fmj-backup-....tar.gz   (stop the website first)'); process.exit(1); }
(async () => {
  const config = getConfig();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fmj-restore-'));
  try {
    await extractTarGz(path.resolve(file), tmp);
    const manifest = JSON.parse(fs.readFileSync(path.join(tmp, 'manifest.json'), 'utf8'));
    for (const f of manifest.files || []) {
      const abs = path.join(tmp, f.path);
      if (!fs.existsSync(abs)) throw new Error(`Missing file in the backup: ${f.path}`);
      const got = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
      if (got !== f.sha256) throw new Error(`Checksum mismatch for ${f.path}`);
    }
    const db = new DatabaseSync(path.join(tmp, 'database', 'fmj.sqlite'), { readOnly: true });
    const ok = db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok';
    db.close();
    if (!ok) throw new Error('The database in this backup failed integrity_check');
    console.log(`Backup verified (created ${manifest.created_at}, version ${manifest.version}).`);
    const pending = path.join(config.dataDir, 'restore-pending');
    fs.rmSync(pending, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(pending), { recursive: true });
    fs.renameSync(tmp, pending);
    fs.writeFileSync(path.join(pending, 'RESTORE-REQUESTED'), JSON.stringify({ backup: path.basename(file), at: new Date().toISOString(), via: 'cli' }));
    if (!applyPendingRestore(config, m => console.log(m))) throw new Error('Restore could not be applied');
    console.log('Restore complete. Start the website again (npm start). The previous data is in data/pre-restore-*.');
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    console.error(`Restore failed, nothing was changed: ${e.message}`);
    process.exit(1);
  }
})();
