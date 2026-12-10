'use strict';
/**
 * Version 3: media is stored locally only. Removes the old external-storage columns from `media`
 * on databases created by Version 2. Non-destructive: if any media row is not stored locally,
 * nothing is dropped and a warning is logged so no working reference is lost.
 * An automatic database backup is taken before this migration runs.
 */
const LEGACY_COLUMNS = ['cloudinary_asset_id', 'cloudinary_public_id', 'cloudinary_version', 'cloudinary_folder', 'secure_url'];

module.exports = {
  up(db, log = () => {}) {
    const cols = db.prepare('PRAGMA table_info(media)').all().map(c => c.name);
    const present = LEGACY_COLUMNS.filter(c => cols.includes(c));
    if (!present.length) return; // fresh Version 3 database
    const external = db.prepare("SELECT COUNT(*) n FROM media WHERE storage != 'local'").get().n;
    const missingFile = db.prepare("SELECT COUNT(*) n FROM media WHERE storage = 'local' AND (local_path IS NULL OR local_path = '')").get().n;
    if (external || missingFile) {
      log(`Kept legacy media columns: ${external} media item(s) are not stored locally. Re-upload them in the Media Library; nothing was removed.`);
      return;
    }
    db.exec('DROP INDEX IF EXISTS idx_media_cld_public_id');
    for (const c of present) db.exec(`ALTER TABLE media DROP COLUMN ${c}`);
    log(`Media table now uses local storage only (removed ${present.length} unused columns; all ${db.prepare('SELECT COUNT(*) n FROM media').get().n} media records kept).`);
  },
};
