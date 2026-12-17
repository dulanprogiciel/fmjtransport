'use strict';
/**
 * V3 -> V4 upgrade: a database at V3's schema (migrations 001-005, legacy password hash, V3 settings)
 * is upgraded in place without losing data or overwriting the existing administrator password.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { start, login, tmpDirs } = require('./helpers');

const MIG = path.join(__dirname, '..', 'server', 'db', 'migrations');
const V3_EMAIL = 'owner@fmj.test';
const V3_PASSWORD = 'Existing-V3-Secret-77';

function legacyHash(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function buildV3Database(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'fmj.sqlite'));
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(`CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  for (const f of fs.readdirSync(MIG).sort().filter(f => f < '006')) {
    if (f.endsWith('.sql')) db.exec(fs.readFileSync(path.join(MIG, f), 'utf8'));
    else require(path.join(MIG, f)).up(db, () => {});
    db.prepare('INSERT INTO schema_migrations (id) VALUES (?)').run(f);
  }
  const hash = legacyHash(V3_PASSWORD);
  db.prepare("INSERT INTO users (email, name, password_hash, role) VALUES (?, 'Owner', ?, 'admin')").run(V3_EMAIL, hash);
  const set = db.prepare('INSERT INTO site_settings (key, value_json) VALUES (?, ?)');
  set.run('navigation', JSON.stringify({ eventsLink: { enabled: true, label_en: 'News', label_fr: 'Nouvelles' }, homepageEventsSection: { enabled: false, limit: 2 } }));
  set.run('developerCredit', JSON.stringify({ enabled: true, text_en: 'A website by', text_fr: 'Un site Web par', name: 'Dulan Progiciel', url: 'https://www.dulanprogiciel.com' }));
  // V3 seeded seven named clients and the "Trusted by industry leaders" text; the upgrade replaces them with the generic section.
  set.run('trustedClients', JSON.stringify({ enabled: true, heading_en: 'TRUSTED BY INDUSTRY LEADERS', heading_fr: "LA CONFIANCE DES LEADERS DE L'INDUSTRIE", description_en: 'Proud to support established companies.', description_fr: "Fiers d'accompagner des entreprises reconnues.", layout: 'grid', animate: true, speed: 1.5, direction: 'left', logoStyle: 'monochrome', position: 'after-about' }));
  set.run('seed:trusted-clients-v1', JSON.stringify({ seededAt: '2026-01-01T00:00:00.000Z' }));
  const client = db.prepare('INSERT INTO clients (name, seed_key, sort_order) VALUES (?, ?, ?)');
  [['Roxboro', 'roxboro'], ['Loiselle', 'loiselle'], ['Demix', 'demix'], ['Excavation Darche', 'excavation-darche'], ['M.Potvin', 'm-potvin'], ['Uniroc', 'uniroc'], ['Pavage SF', 'pavage-sf']]
    .forEach(([name, key], i) => client.run(name, key, i));
  client.run('Partner With Logo', null, 7);
  // Owner details saved before the owner photo was removed and the owner renamed.
  set.run('content:company', JSON.stringify({ owner_name: 'Prabath Cooray', owner_photo: '/assets/img/owner-prabath-cooray.jpg', owner_photo_alt: { en: 'Prabath Cooray, owner', fr: 'Prabath Cooray, propriétaire' }, owner_bio: { en: 'Prabath Cooray founded FMJ.', fr: 'Prabath Cooray a fondé FMJ.' } }));
  db.close();
  return hash;
}

test('V3 database upgrades in place: data kept, password untouched, migrations idempotent', async () => {
  const dirs = tmpDirs();
  const v3Hash = buildV3Database(dirs.dataDir);
  const logs = [];
  const env = { ADMIN_EMAIL: V3_EMAIL, ADMIN_PASSWORD: 'Some-Other-Password-99' };

  const srv = await start({ dirs, env, log: m => logs.push(String(m)) });
  try {
    assert.ok(logs.some(l => /backed up/i.test(l)), 'pre-migration backup logged');
    const backups = fs.readdirSync(path.join(dirs.dataDir, 'backups'));
    assert.ok(backups.some(f => f.includes('before-006')), 'before-006 backup file exists');

    const db = srv.ctx.db;
    assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM users').get().n, 1, 'no extra admin created');
    assert.strictEqual(db.prepare('SELECT password_hash h FROM users WHERE email = ?').get(V3_EMAIL).h, v3Hash, 'hash untouched before login');

    await assert.rejects(login(srv.base, { email: V3_EMAIL, password: 'Some-Other-Password-99' }), 'env password must not replace the V3 password');
    const a = await login(srv.base, { email: V3_EMAIL, password: V3_PASSWORD });
    assert.ok(a.user, 'V3 password still works');
    const newHash = db.prepare('SELECT password_hash h FROM users WHERE email = ?').get(V3_EMAIL).h;
    assert.notStrictEqual(newHash, v3Hash, 'legacy hash upgraded on login');
    assert.strictEqual(newHash.split('$').length, 6);

    const nav = await a.call('GET', '/api/admin/settings/navigation');
    assert.strictEqual(nav.status, 200);
    assert.strictEqual(nav.body.eventsLink.label_fr, 'Nouvelles');
    assert.strictEqual(nav.body.homepageEventsSection.enabled, false);
    assert.strictEqual(nav.body.homepageEventsSection.limit, 2);

    const home = await (await fetch(`${srv.base}/`)).text();
    assert.ok(home.includes('>Nouvelles<'), 'renamed menu label kept');
    assert.ok(home.includes('Dulan Progiciel'), 'developer credit kept');

    const ev = db.prepare('SELECT id FROM company_events').all();
    assert.strictEqual(ev.length, 1, 'Christmas 2026 event present');
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM event_media WHERE event_id = ?").get(ev[0].id).n, 5, 'five photos');
    assert.deepStrictEqual(db.prepare('SELECT name FROM clients').all().map(r => r.name), ['Partner With Logo'], 'the seven named V3 clients are removed; others kept');
    const tc = (await a.call('GET', '/api/admin/clients')).body.settings;
    assert.strictEqual(tc.heading_en, 'We have great clients');
    assert.strictEqual(tc.heading_fr, 'Nous avons de formidables clients');
    assert.strictEqual(tc.points_en.length, 5);
    assert.strictEqual(tc.layout, 'grid', 'other section settings kept');
    const company = (await a.call('GET', '/api/admin/content/settings/company')).body.data;
    assert.strictEqual(company.owner_name, 'Pro Cooray');
    assert.strictEqual(company.owner_bio.fr, 'Pro Cooray a fondé FMJ.');
    assert.ok(!('owner_photo' in company), 'owner photo field removed');
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM site_settings WHERE value_json LIKE '%Prabath%'").get().n, 0);
    const homeFr = await (await fetch(`${srv.base}/fr/`)).text();
    assert.ok(homeFr.includes('Nous avons de formidables clients'));
    assert.ok(!/Roxboro|Prabath|owner-prabath/.test(homeFr), 'no client names, old owner name or owner photo');
  } finally { await srv.stop(); }

  logs.length = 0;
  const srv2 = await start({ dirs, env, log: m => logs.push(String(m)) });
  try {
    assert.ok(!logs.some(l => /backed up/i.test(l)), 'no migration on second start');
    assert.strictEqual(srv2.ctx.db.prepare("SELECT COUNT(*) n FROM content_items WHERE collection = 'services'").get().n, 4, 'services not duplicated');
    assert.strictEqual(srv2.ctx.db.prepare('SELECT COUNT(*) n FROM company_events').get().n, 1, 'event not duplicated');
  } finally { await srv2.stop(); }
});
