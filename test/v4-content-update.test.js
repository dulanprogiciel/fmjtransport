'use strict';
/** Owner photo removed, owner renamed, homepage media managed in the admin, "Website text & labels". */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { start, login } = require('./helpers');
const { ensureUser } = require('../server/lib/auth');
const { UI_TEXT } = require('../server/views/i18n');

const ROOT = path.join(__dirname, '..');
const html = async (base, p) => (await fetch(base + p)).text();

test('the owner photo is gone and the old owner name appears nowhere in the package', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'public', 'assets', 'img', 'owner-prabath-cooray.jpg')));
  const offenders = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', 'dist', 'data', 'storage', '.git', 'test'].includes(f.name)) continue;
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      // Only the one-time migration that renames stored text may contain the old name.
      else if (/\.(js|sql|html|css|json|md)$/.test(f.name) && !p.endsWith('007_generic_clients_owner.js') && /prabath/i.test(fs.readFileSync(p, 'utf8'))) offenders.push(path.relative(ROOT, p));
    }
  })(ROOT);
  assert.deepEqual(offenders, []);
});

test('About photo, hero image, video and poster are managed from the Homepage page', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const admin = await login(srv.base);

  let page = await html(srv.base, '/en/');
  assert.match(page, /src="\/assets\/img\/fmj-truck-01-front\.jpg"[^>]*class="about__photo"/, 'truck photo beside the About text');
  assert.match(page, /Under Pro Cooray/);
  assert.match(page, /<strong>Pro Cooray<\/strong>/);
  assert.doesNotMatch(page, /Prabath|owner-prabath/);

  const fields = (await admin.call('GET', '/api/admin/content/schemas')).body.singletons;
  assert.ok(fields.home.fields.some(f => f.key === 'about_photo' && f.type === 'image'));
  assert.ok(!fields.company.fields.some(f => f.key === 'owner_photo'), 'no owner photo field');

  // Replace
  let r = await admin.call('PUT', '/api/admin/content/settings/home', { data: { about_photo: '/assets/img/fmj-black-truck.jpg', about_photo_alt: { en: 'Black truck', fr: 'Camion noir' }, hero_image: '/assets/img/fmj-truck-01-side.jpg', video_poster: '/assets/img/fmj-montreal-night.jpg' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  page = await html(srv.base, '/en/');
  assert.match(page, /src="\/assets\/img\/fmj-black-truck\.jpg" alt="Black truck"[^>]*class="about__photo"/);
  assert.match(page, /src="\/assets\/img\/fmj-truck-01-side\.jpg"[^>]*class="hero__truck"/);
  assert.match(page, /poster="\/assets\/img\/fmj-montreal-night\.jpg"/);
  assert.match(await html(srv.base, '/fr/'), /alt="Camion noir"/);

  // Remove
  r = await admin.call('PUT', '/api/admin/content/settings/home', { data: { about_photo: null, video_file: null } });
  assert.equal(r.status, 200);
  page = await html(srv.base, '/en/');
  assert.doesNotMatch(page, /about__photo/, 'About text stays without a photo');
  assert.match(page, /id="about"/);
  assert.doesNotMatch(page, /video-section/, 'video section hidden without a video');

  // Add back (a file outside the media library and the public assets is refused)
  assert.equal((await admin.call('PUT', '/api/admin/content/settings/home', { data: { video_file: 999999 } })).status, 400);
  r = await admin.call('PUT', '/api/admin/content/settings/home', { data: { video_file: '/assets/video/fmj-commercial.mp4', about_photo: '/assets/img/fmj-truck-01-front.jpg' } });
  assert.equal(r.status, 200);
  page = await html(srv.base, '/en/');
  assert.match(page, /video-section/);
  assert.match(page, /about__photo/);
});

test('Website text & labels: 121 bilingual entries, editable, clearing restores the default', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const admin = await login(srv.base);

  const list = (await admin.call('GET', '/api/admin/ui-text')).body.items;
  assert.equal(list.length, 121);
  assert.equal(UI_TEXT.length, 121);
  for (const it of list) assert.ok(it.default.en && it.default.fr && it.label && it.group, it.key);

  assert.match(await html(srv.base, '/fr/'), />Envoyer ma demande</);
  let r = await admin.call('PUT', '/api/admin/ui-text', { values: { 'form.submit': { fr: 'Obtenir mon prix', en: 'Get my price' }, 'msg.pageNotFound': { en: 'Nothing here <b>' } } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.changed.sort(), ['form.submit', 'msg.pageNotFound']);
  assert.match(await html(srv.base, '/fr/'), />Obtenir mon prix</);
  assert.match(await html(srv.base, '/en/'), />Get my price</);
  const nf = await html(srv.base, '/en/missing-page');
  assert.match(nf, /Nothing here &lt;b&gt;/, 'text is escaped, never HTML');

  // Form messages use the saved text with the phone number filled in.
  await admin.call('PUT', '/api/admin/ui-text', { values: { 'msg.formExpired': { en: 'Too old, call {phone}.' } } });
  const res = await fetch(srv.base + '/forms/quote', { method: 'POST', headers: { 'content-type': 'application/json', origin: srv.base, 'x-requested-with': 'fetch' }, body: JSON.stringify({ lang: 'en', ft: 'bad' }) });
  assert.equal((await res.json()).error, 'Too old, call (438) 889-7399.');

  // Clearing restores the default.
  r = await admin.call('PUT', '/api/admin/ui-text', { values: { 'form.submit': { fr: '', en: '' } } });
  assert.equal(r.status, 200);
  assert.match(await html(srv.base, '/fr/'), />Envoyer ma demande</);
  const saved = (await admin.call('GET', '/api/admin/ui-text')).body.items.find(i => i.key === 'form.submit');
  assert.deepEqual(saved.value, { en: '', fr: '' });

  // Validation
  assert.equal((await admin.call('PUT', '/api/admin/ui-text', { values: { 'no.such.key': { en: 'x' } } })).status, 400);
  assert.equal((await admin.call('PUT', '/api/admin/ui-text', { values: { photoMany: { en: 'many photos' } } })).status, 400, '{n} must stay');
  assert.equal((await admin.call('PUT', '/api/admin/ui-text', { values: { 'form.submit': { en: 'x'.repeat(401) } } })).status, 400);

  // Viewers can read but not change the texts.
  ensureUser(srv.ctx.db, { email: 'viewer@test.local', password: 'Role-Test-Passphrase-26', role: 'viewer' });
  const viewer = await login(srv.base, { email: 'viewer@test.local', password: 'Role-Test-Passphrase-26' });
  assert.equal((await viewer.call('GET', '/api/admin/ui-text')).status, 200);
  assert.equal((await viewer.call('PUT', '/api/admin/ui-text', { values: { 'form.submit': { en: 'x' } } })).status, 403);

  // Saved texts survive a restart.
  const dirs = srv.dirs;
  await srv.stop();
  const again = await start({ dirs });
  t.after(() => again.stop());
  assert.match(await html(again.base, '/en/missing-page'), /Nothing here &lt;b&gt;/);
});
