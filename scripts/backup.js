'use strict';
// Full backup (database snapshot + public media + private documents + encryption key) as a verified .tar.gz in BACKUP_DIR
// (default data/backups). Safe to run while the website is running. Usage: npm run backup
require('../server/config').loadEnvFile();
const { getConfig } = require('../server/config');
const { openDatabase } = require('../server/db');
const { createSettingsService } = require('../server/lib/settings');
const { createAuditService } = require('../server/lib/audit');
const { createBackupService } = require('../server/lib/backup');

(async () => {
  const config = getConfig();
  const db = openDatabase(config.dbFile);
  const backups = createBackupService(db, config, { audit: createAuditService(db), settings: createSettingsService(db), log: m => console.log(m) });
  const b = await backups.create({ kind: 'manual' });
  const v = await backups.verify(b.id);
  db.close();
  console.log(`Backup: ${b.file} (${(b.bytes / 1048576).toFixed(1)} MB) in ${config.backupDir}`);
  console.log(v.ok ? 'Verified: checksums match and the database copy passed integrity_check.' : `Verification FAILED: ${v.error || (v.problems || []).join('; ')}`);
  process.exit(v.ok ? 0 : 1);
})().catch(e => { console.error(`Backup failed: ${e.message}`); process.exit(1); });
