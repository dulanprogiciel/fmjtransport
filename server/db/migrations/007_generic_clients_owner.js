'use strict';
/**
 * Content update, applied once (an automatic database backup is taken first):
 * - Clients section: removes the seven named clients seeded in Version 3 and replaces the section text with the
 *   generic "We have great clients" heading, paragraph and points. Client logos added by an administrator are kept.
 * - Owner photo: the company information no longer points to the removed owner photograph.
 * - Renames "Prabath Cooray" to "Pro Cooray" in all stored text (content, settings, revisions, events, media text).
 *   The audit log is append-only and keeps its history as it was.
 */
const { SETTINGS_DEFAULTS } = require('../../lib/clients');

const OLD_NAME = 'Prabath Cooray';
const NEW_NAME = 'Pro Cooray';
const SEEDED = [
  ['roxboro', 'Roxboro'], ['loiselle', 'Loiselle'], ['demix', 'Demix'], ['excavation-darche', 'Excavation Darche'],
  ['m-potvin', 'M.Potvin'], ['uniroc', 'Uniroc'], ['pavage-sf', 'Pavage SF'],
];
const SKIP_TABLES = new Set(['audit_log', 'schema_migrations']);

module.exports = {
  up(db, log = () => {}) {
    const hasTable = name => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
    const getSetting = key => {
      const row = db.prepare('SELECT value_json FROM site_settings WHERE key = ?').get(key);
      try { return row ? JSON.parse(row.value_json) : null; } catch { return null; }
    };
    const setSetting = (key, value) => db.prepare("UPDATE site_settings SET value_json = ?, updated_at = datetime('now') WHERE key = ?").run(JSON.stringify(value), key);

    // 1. Named clients from Version 3.
    if (hasTable('clients')) {
      const keys = SEEDED.map(([k]) => k);
      const names = SEEDED.map(([, n]) => n.toLowerCase());
      const r = db.prepare(`DELETE FROM clients WHERE seed_key IN (${keys.map(() => '?').join(',')}) OR lower(name) IN (${names.map(() => '?').join(',')})`).run(...keys, ...names);
      if (r.changes) log(`Removed ${r.changes} named client(s) from the clients section.`);
    }

    if (hasTable('site_settings')) {
      // 2. Clients section text.
      const tc = getSetting('trustedClients');
      if (tc) {
        const pick = ['eyebrow_en', 'eyebrow_fr', 'heading_en', 'heading_fr', 'description_en', 'description_fr', 'points_en', 'points_fr'];
        setSetting('trustedClients', { ...tc, ...Object.fromEntries(pick.map(k => [k, SETTINGS_DEFAULTS[k]])) });
      }

      // 3. Owner photo no longer referenced by the company information.
      const company = getSetting('content:company');
      if (company && ('owner_photo' in company || 'owner_photo_alt' in company)) {
        delete company.owner_photo;
        delete company.owner_photo_alt;
        setSetting('content:company', company);
      }
    }

    // 4. Owner name in every stored text column.
    let changed = 0;
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name).filter(n => !SKIP_TABLES.has(n));
    for (const t of tables) {
      const cols = db.prepare(`PRAGMA table_info("${t}")`).all().filter(c => /TEXT|CHAR|CLOB|^$/i.test(c.type || ''));
      for (const c of cols) {
        changed += db.prepare(`UPDATE "${t}" SET "${c.name}" = REPLACE("${c.name}", ?, ?) WHERE "${c.name}" LIKE ?`).run(OLD_NAME, NEW_NAME, `%${OLD_NAME}%`).changes;
      }
    }
    if (changed) log(`Renamed "${OLD_NAME}" to "${NEW_NAME}" in ${changed} stored value(s).`);
  },
};
