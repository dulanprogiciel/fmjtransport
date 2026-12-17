'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { start, login, tmpDirs } = require('./helpers');
const { ensureUser } = require('../server/lib/auth');
const { SETTINGS_DEFAULTS } = require('../server/lib/clients');

const ROOT = path.join(__dirname, '..');
const html = async (base, p) => { const r = await fetch(base + p); return { status: r.status, text: await r.text() }; };
const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 60"><rect width="240" height="60" fill="#0055a5"/></svg>';

test('Cloudinary is completely removed', async t => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(!JSON.stringify(pkg).toLowerCase().includes('cloudinary'));
  const lock = fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8').toLowerCase();
  assert.ok(!lock.includes('cloudinary'));
  assert.ok(!fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8').toLowerCase().includes('cloudinary'));
  // Source files: only the one-time migration that drops the old columns may name them.
  const offenders = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', 'dist', 'data', 'storage', 'docs', 'test'].includes(f.name)) continue;
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (/\.(js|sql|html|css|json)$/.test(f.name) && !p.endsWith('004_local_media_only.js') && fs.readFileSync(p, 'utf8').toLowerCase().includes('cloudinary')) offenders.push(path.relative(ROOT, p));
    }
  })(ROOT);
  assert.deepEqual(offenders, []);
  assert.ok(!fs.existsSync(path.join(ROOT, 'server', 'lib', 'cloudinary.js')));

  const srv = await start();
  t.after(() => srv.stop());
  const admin = await login(srv.base);
  const sys = (await admin.call('GET', '/api/admin/system')).body;
  assert.equal(sys.storage, 'local');
  assert.deepEqual(sys.media.missing, [], 'all seeded media files exist on disk');
  assert.equal((await admin.call('POST', '/api/admin/media/import-cloudinary', { urls: ['x'] })).status, 404);
  const cols = srv.ctx.db.prepare('PRAGMA table_info(media)').all().map(c => c.name);
  assert.ok(!cols.some(c => c.includes('cloudinary') || c === 'secure_url'));
  assert.doesNotMatch((await fetch(srv.base + '/en/')).headers.get('content-security-policy'), /cloudinary/);
});

test('Clients section: generic text, optional logos, settings, persistence', async t => {
  const dirs = tmpDirs();
  let srv = await start({ dirs });
  t.after(() => srv.stop());

  await t.test('no client is named: heading, paragraph and five generic points, between About and the video', async () => {
    const admin = await login(srv.base);
    const { items, settings } = (await admin.call('GET', '/api/admin/clients')).body;
    assert.deepEqual(items, [], 'no clients are seeded');
    assert.equal(settings.heading_en, 'We have great clients');
    assert.equal(settings.heading_fr, 'Nous avons de formidables clients');
    assert.deepEqual(settings.points_en, SETTINGS_DEFAULTS.points_en);
    assert.equal(settings.points_en.length, 5);
    assert.ok(settings.points_en.includes('Construction companies') && settings.points_en.includes('Municipalities'));
    assert.equal(settings.points_fr.length, 5);
    const en = (await html(srv.base, '/en/')).text;
    const fr = (await html(srv.base, '/fr/')).text;
    assert.match(en, /We have great clients/);
    assert.match(fr, /Nous avons de formidables clients/);
    assert.match(fr, /Municipalités/);
    assert.equal((en.match(/class="clients__point"/g) || []).length, 5);
    for (const n of ['Roxboro', 'Loiselle', 'Demix', 'Excavation Darche', 'M.Potvin', 'Uniroc', 'Pavage SF', 'TRUSTED BY']) assert.ok(!en.includes(n) && !fr.includes(n), n);
    assert.doesNotMatch(en, /clients__set|clients__grid/, 'no logo strip until a logo is added');
    const about = en.indexOf('id="about"'), clients = en.indexOf('id="clients"'), video = en.indexOf('video-section'), fleet = en.indexOf('id="fleet"');
    assert.ok(about < clients && clients < video && video < fleet, 'placed between the company introduction and the fleet showcase');
    assert.match(en, /\/css\/clients\.css/);
    const api = await (await fetch(srv.base + '/api/public/clients?lang=fr')).json();
    assert.equal(api.heading, 'Nous avons de formidables clients');
    assert.equal(api.points.length, 5);
  });

  await t.test('clients can be added with an uploaded logo, edited, hidden, reordered, archived and deleted', async () => {
    const admin = await login(srv.base);
    const fd = new FormData();
    fd.append('folder', 'clients');
    fd.append('accept', 'image');
    fd.append('files', new Blob([LOGO_SVG], { type: 'image/svg+xml' }), 'acme-logo.svg');
    const up = await admin.call('POST', '/api/admin/media/upload', fd);
    assert.equal(up.status, 200, JSON.stringify(up.body));
    const logo = up.body.results[0].media;
    assert.equal(logo.storage, 'local');
    assert.equal(logo.width, 240);
    const served = await fetch(srv.base + logo.url);
    assert.equal(served.status, 200);
    assert.match(served.headers.get('content-security-policy'), /default-src 'none'/, 'SVGs cannot run scripts');

    const bad = new FormData();
    bad.append('files', new Blob(['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'], { type: 'image/svg+xml' }), 'x.svg');
    assert.equal((await admin.call('POST', '/api/admin/media/upload', bad)).status, 415);

    let r = await admin.call('POST', '/api/admin/clients', { name: '' });
    assert.equal(r.status, 400);
    r = await admin.call('POST', '/api/admin/clients', { name: 'Test Client', link_enabled: true });
    assert.equal(r.status, 400, 'link needs a website');
    r = await admin.call('POST', '/api/admin/clients', { name: 'Test Client', website_url: 'javascript:alert(1)' });
    assert.equal(r.status, 400);
    r = await admin.call('POST', '/api/admin/clients', { name: 'Test Client', website_url: 'https://example.com', link_enabled: true, logo_media_id: logo.id, alt_en: 'Test Client logo', alt_fr: 'Logo de Test Client', logo_scale: 1.2 });
    assert.equal(r.status, 201);
    const id = r.body.id;
    let page = (await html(srv.base, '/en/')).text;
    assert.match(page, new RegExp(`href="https://example.com/" class="client__inner client__inner--logo" style="--s:1.2" target="_blank" rel="noopener noreferrer"`));
    assert.match(page, /alt="Test Client logo"/);
    assert.match((await html(srv.base, '/fr/')).text, /alt="Logo de Test Client"/);

    r = await admin.call('PUT', `/api/admin/clients/${id}`, { name: 'Test Client Renamed', link_enabled: false });
    assert.equal(r.body.name, 'Test Client Renamed');
    page = (await html(srv.base, '/en/')).text;
    assert.doesNotMatch(page, /href="https:\/\/example.com\/"/, 'link disabled');

    await admin.call('PUT', `/api/admin/clients/${id}`, { visible: false });
    assert.doesNotMatch((await html(srv.base, '/en/')).text, /Test Client logo/, 'hidden client not public');
    await admin.call('PUT', `/api/admin/clients/${id}`, { visible: true });

    const ids = (await admin.call('GET', '/api/admin/clients')).body.items.map(c => c.id);
    r = await admin.call('PUT', '/api/admin/clients/order', { ids: [...ids].reverse() });
    assert.equal(r.body.items[0].id, id);
    assert.equal((await (await fetch(srv.base + '/api/public/clients')).json()).items[0].id, id);
    assert.equal((await admin.call('PUT', '/api/admin/clients/order', { ids: [999] })).status, 400);

    await admin.call('PUT', `/api/admin/clients/${id}`, { archived: true });
    assert.ok(!(await (await fetch(srv.base + '/api/public/clients')).json()).items.some(c => c.id === id));
    assert.equal((await admin.call('DELETE', `/api/admin/clients/${id}`, {})).status, 400);
    r = await admin.call('DELETE', `/api/admin/clients/${id}`, { confirm: 'DELETE' });
    assert.equal(r.body.logoKept, true);
    assert.equal((await admin.call('GET', `/api/admin/media/${logo.id}`)).status, 200);

    // A client without a logo is never shown, so no client is named as text on the website.
    r = await admin.call('POST', '/api/admin/clients', { name: 'Name Only Client' });
    assert.equal(r.status, 201);
    assert.doesNotMatch((await html(srv.base, '/en/')).text, /Name Only Client/);
    assert.ok(!(await (await fetch(srv.base + '/api/public/clients')).json()).items.some(c => c.id === r.body.id));
    await admin.call('DELETE', `/api/admin/clients/${r.body.id}`, { confirm: 'DELETE' });

    // Keep one visible logo for the layout tests below.
    r = await admin.call('POST', '/api/admin/clients', { name: 'Kept Logo', logo_media_id: logo.id, alt_en: 'Kept logo', alt_fr: 'Logo conservé' });
    assert.equal(r.status, 201);
    page = (await html(srv.base, '/en/')).text;
    assert.match(page, /clients__set" aria-hidden="true"/, 'duplicate set for a seamless loop is hidden from screen readers');
    assert.match(page, /clients--has-logos/);
  });

  await t.test('section settings: text and points, grid, animation off, direction, logo style, position, disable', async () => {
    const admin = await login(srv.base);
    let r = await admin.call('PUT', '/api/admin/clients/settings', { eyebrow_en: 'Who we serve', points_en: ['Builders', 'Cities', '  '], description_en: 'A short paragraph.' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.points_en, ['Builders', 'Cities'], 'empty points dropped');
    let page = (await html(srv.base, '/en/')).text;
    assert.match(page, /Who we serve/);
    assert.match(page, /A short paragraph\./);
    assert.equal((page.match(/class="clients__point"/g) || []).length, 2);
    assert.equal((await admin.call('PUT', '/api/admin/clients/settings', { points_en: Array.from({ length: 9 }, (_, i) => `Point ${i}`) })).status, 400, 'at most 8 points');
    assert.equal((await admin.call('PUT', '/api/admin/clients/settings', { heading_fr: ' ' })).status, 400, 'heading required');
    await admin.call('PUT', '/api/admin/clients/settings', { eyebrow_en: '', points_en: [] });
    page = (await html(srv.base, '/en/')).text;
    assert.doesNotMatch(page, /clients__points|Who we serve/, 'empty label and points are hidden');
    r = await admin.call('PUT', '/api/admin/clients/settings', { layout: 'grid' });
    assert.equal(r.status, 200);
    page = (await html(srv.base, '/en/')).text;
    assert.match(page, /clients__grid/);
    assert.doesNotMatch(page, /clients__marquee/);
    await admin.call('PUT', '/api/admin/clients/settings', { layout: 'marquee', animate: false });
    assert.match((await html(srv.base, '/en/')).text, /clients__grid/, 'animation off shows a static row');
    await admin.call('PUT', '/api/admin/clients/settings', { animate: true, direction: 'right', speed: 2, logoStyle: 'original', position: 'before-quote', heading_en: 'OUR PARTNERS' });
    page = (await html(srv.base, '/en/')).text;
    assert.match(page, /data-direction="right"/);
    assert.match(page, /clients--original/);
    assert.match(page, /OUR PARTNERS/);
    assert.ok(page.indexOf('id="clients"') > page.indexOf('id="careers"') && page.indexOf('id="clients"') < page.indexOf('id="quote"'));
    assert.equal((await admin.call('PUT', '/api/admin/clients/settings', { speed: 9 })).status, 400);
    assert.equal((await admin.call('PUT', '/api/admin/clients/settings', { position: 'footer' })).status, 400);
    const prev = await admin.call('POST', '/api/admin/clients/preview', { settings: { layout: 'grid' }, lang: 'fr' });
    assert.match(prev.body.html, /clients__grid/);
    await admin.call('PUT', '/api/admin/clients/settings', { enabled: false });
    page = (await html(srv.base, '/en/')).text;
    assert.doesNotMatch(page, /id="clients"|clients\.css|TRUSTED BY|OUR PARTNERS/, 'removed completely');
    assert.equal((await (await fetch(srv.base + '/api/public/clients')).json()).enabled, false);
  });

  await t.test('permissions: signed-out, viewer and editor limits', async () => {
    assert.equal((await fetch(srv.base + '/api/admin/clients', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"X"}' })).status, 401);
    ensureUser(srv.ctx.db, { email: 'v@test.local', password: 'viewer-password-1', role: 'viewer' });
    ensureUser(srv.ctx.db, { email: 'e@test.local', password: 'editor-password-1', role: 'editor' });
    const viewer = await login(srv.base, { email: 'v@test.local', password: 'viewer-password-1' });
    const editor = await login(srv.base, { email: 'e@test.local', password: 'editor-password-1' });
    assert.equal((await viewer.call('POST', '/api/admin/clients', { name: 'X' })).status, 403);
    assert.equal((await viewer.call('PUT', '/api/admin/settings/footer', { enabled: false })).status, 403);
    assert.equal((await editor.call('PUT', '/api/admin/clients/settings', { enabled: true })).status, 403, 'section settings are admin-only');
    const r = await editor.call('POST', '/api/admin/clients', { name: 'Editor Added' });
    assert.equal(r.status, 201, 'editors manage the client list');
    await editor.call('DELETE', `/api/admin/clients/${r.body.id}`, { confirm: 'DELETE' });
    assert.equal((await editor.call('POST', '/api/admin/clients', { name: 'Y' }, { csrf: false })).status, 403, 'CSRF required');
  });

  await t.test('settings and clients persist after restart; no client is ever seeded', async () => {
    const admin = await login(srv.base);
    await admin.call('PUT', '/api/admin/clients/settings', { enabled: true, layout: 'grid', speed: 1.5, heading_en: 'Our clients count on us' });
    const before = (await admin.call('GET', '/api/admin/clients')).body.items.map(c => c.name);
    await srv.stop();
    srv = await start({ dirs });
    await srv.stop();
    srv = await start({ dirs }); // two restarts
    const a2 = await login(srv.base);
    const { items, settings } = (await a2.call('GET', '/api/admin/clients')).body;
    assert.equal(settings.layout, 'grid');
    assert.equal(settings.speed, 1.5);
    assert.equal(settings.heading_en, 'Our clients count on us');
    assert.deepEqual(items.map(c => c.name), before);
    assert.equal(srv.ctx.db.prepare("SELECT COUNT(*) n FROM clients WHERE name = 'Roxboro'").get().n, 0);
  });
});

test('developer credit appears on every public page and is managed in the admin panel', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const admin = await login(srv.base);
  const [{ id }] = (await admin.call('GET', '/api/admin/events')).body.items;
  await admin.call('PUT', `/api/admin/events/${id}`, { photo_permission_confirmed: true });
  const ev = (await admin.call('POST', `/api/admin/events/${id}/status`, { status: 'published' })).body;
  const pages = ['/en/', '/en/events', `/en/events/${ev.translations.en.slug}`, '/en/no-such-page'];
  for (const p of pages) {
    const { text } = await html(srv.base, p);
    assert.match(text, /A website by <a href="https:\/\/www\.dulanprogiciel\.com" target="_blank" rel="noopener noreferrer">Dulan Progiciel<\/a>/, p);
  }
  for (const p of ['/fr/', '/fr/evenements', `/fr/evenements/${ev.translations.fr.slug}`, '/fr/introuvable']) {
    assert.match((await html(srv.base, p)).text, /Un site Web par <a href="https:\/\/www\.dulanprogiciel\.com"/, p);
  }
  assert.equal((await admin.call('PUT', '/api/admin/settings/footer', { url: 'not a url' })).status, 400);
  await admin.call('PUT', '/api/admin/settings/footer', { text_en: 'Crafted by', url: 'https://example.org' });
  assert.match((await html(srv.base, '/en/')).text, /Crafted by <a href="https:\/\/example\.org"/);
  await admin.call('PUT', '/api/admin/settings/footer', { enabled: false });
  assert.doesNotMatch((await html(srv.base, '/en/')).text, /dev-credit/);
});

test('upgrading keeps data: automatic backup, existing admin password unchanged', async t => {
  const dirs = tmpDirs();
  let srv = await start({ dirs });
  const admin = await login(srv.base);
  await admin.call('PUT', '/api/admin/settings/seasonal/christmas', { snow: { intensity: 'heavy' } });
  // Simulate a database from before the latest migration, then restart.
  srv.ctx.db.prepare("DELETE FROM schema_migrations WHERE id = '005_trusted_clients.sql'").run();
  await srv.stop();
  const logs = [];
  srv = await start({ dirs, env: { ADMIN_PASSWORD: 'a-different-password-999' }, log: m => logs.push(m) });
  t.after(() => srv.stop());
  assert.ok(logs.some(l => /backed up to/.test(l)), logs.join('\n'));
  const backups = fs.readdirSync(path.join(dirs.dataDir, 'backups'));
  assert.equal(backups.length, 1);
  assert.match(backups[0], /before-005_trusted_clients\.sqlite$/);
  // Original password still works; the .env value does not overwrite it.
  const again = await login(srv.base);
  assert.equal(again.user.role, 'admin');
  const st = (await again.call('GET', '/api/admin/settings/seasonal/christmas')).body.settings;
  assert.equal(st.snow.intensity, 'heavy');
  assert.equal((await again.call('GET', '/api/admin/clients')).body.items.length, 0, 'no named clients are seeded');
});
