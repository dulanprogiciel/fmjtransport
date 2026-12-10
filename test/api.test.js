'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { start, login, tmpDirs } = require('./helpers');
const { ensureUser } = require('../server/lib/auth');

const PHOTO = fs.readFileSync(path.join(__dirname, '..', 'seed', 'events', 'christmas-2026', 'christmas-2026-02.jpg'));
const html = async (base, p, headers = {}) => { const r = await fetch(base + p, { headers }); return { status: r.status, text: await r.text(), headers: r.headers }; };

test('public site, Christmas Mode and admin settings', async t => {
  const dirs = tmpDirs();
  let srv = await start({ dirs });
  t.after(() => srv.stop());
  const { base } = srv;

  await t.test('existing homepage renders in English and French with the hero label for the Santa hat', async () => {
    const en = await html(base, '/en/');
    const fr = await html(base, '/fr/');
    assert.equal(en.status, 200);
    assert.match(en.text, /data-santa-anchor>Since 2009 · Saint-Laurent, QC</);
    assert.match(fr.text, /data-santa-anchor>Depuis 2009 · Saint-Laurent, QC</);
    for (const p of [en.text, fr.text]) {
      assert.match(p, /id="quoteForm"/, 'quote form still present');
      assert.match(p, /hero-truck\.png/, 'truck image still present');
      assert.match(p, /href="#services"/, 'navigation anchors unchanged');
    }
    const root = await fetch(base + '/', { redirect: 'manual', headers: { 'accept-language': 'fr-CA,fr;q=0.9' } });
    assert.equal(root.headers.get('location'), '/fr/');
  });

  await t.test('Christmas Mode is on by default in December 2026 and only loads on the homepage', async () => {
    const pub = await (await fetch(base + '/api/public/seasonal')).json();
    // Whether it shows depends on today's date in Toronto; the default schedule is Dec 1 - Jan 2.
    const now = require('../server/lib/timezone').torontoWallClock().slice(5);
    const inSeason = now >= '12-01' || now <= '01-02T23:59';
    assert.equal(pub.christmas.active, inSeason);
    const home = await html(base, '/en/');
    assert.equal(/id="fmj-seasonal"/.test(home.text), inSeason);
    const events = await html(base, '/en/events');
    assert.doesNotMatch(events.text, /id="fmj-seasonal"/, 'homepage-only by default');
  });

  await t.test('unauthenticated and unauthorized users cannot change settings or upload', async () => {
    let r = await fetch(base + '/api/admin/settings/seasonal/christmas', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"enabled":false}' });
    assert.equal(r.status, 401);
    const fd = new FormData();
    fd.append('files', new Blob([PHOTO], { type: 'image/jpeg' }), 'x.jpg');
    r = await fetch(base + '/api/admin/media/upload', { method: 'POST', body: fd });
    assert.equal(r.status, 401);

    ensureUser(srv.ctx.db, { email: 'viewer@test.local', password: 'viewer-password-1', role: 'viewer' });
    ensureUser(srv.ctx.db, { email: 'editor@test.local', password: 'editor-password-1', role: 'editor' });
    const viewer = await login(base, { email: 'viewer@test.local', password: 'viewer-password-1' });
    const editor = await login(base, { email: 'editor@test.local', password: 'editor-password-1' });
    assert.equal((await viewer.call('PUT', '/api/admin/settings/seasonal/christmas', { enabled: false })).status, 403);
    assert.equal((await editor.call('PUT', '/api/admin/settings/seasonal/christmas', { enabled: false })).status, 403);
    const fd2 = new FormData();
    fd2.append('files', new Blob([PHOTO], { type: 'image/jpeg' }), 'x.jpg');
    assert.equal((await viewer.call('POST', '/api/admin/media/upload', fd2)).status, 403);
    const bad = await fetch(base + '/api/admin/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'admin@test.local', password: 'wrong' }) });
    assert.equal(bad.status, 401);
  });

  await t.test('writes need a CSRF token', async () => {
    const admin = await login(base);
    const r = await admin.call('PUT', '/api/admin/settings/seasonal/christmas', { enabled: false }, { csrf: false });
    assert.equal(r.status, 403);
  });

  await t.test('admin toggles Christmas Mode and individual effects; the site follows without redeploy', async () => {
    const admin = await login(base);
    let r = await admin.call('PUT', '/api/admin/settings/seasonal/christmas', { enabled: true, activationMode: 'manual', effects: { snow: true, santaHat: false, lights: true, greeting: false }, snow: { intensity: 'heavy', size: 1.6, speed: 0.5, opacity: 0.6 }, santaHat: { speed: 2 } });
    assert.equal(r.status, 200);
    assert.equal(r.body.status.active, true);
    let home = await html(base, '/en/');
    const cfg = JSON.parse(home.text.match(/<script type="application\/json" id="fmj-seasonal">(.*?)<\/script>/)[1]);
    assert.deepEqual(cfg.effects, { snow: true, santaHat: false, lights: true, greeting: false });
    assert.equal(cfg.snow.intensity, 'heavy');
    assert.equal(cfg.snow.size, 1.6);
    assert.match(home.text, /\/js\/seasonal\.js/);

    r = await admin.call('PUT', '/api/admin/settings/seasonal/christmas', { displayLocation: 'all' });
    assert.match((await html(base, '/fr/evenements')).text, /id="fmj-seasonal"/);

    r = await admin.call('PUT', '/api/admin/settings/seasonal/christmas', { enabled: false });
    home = await html(base, '/en/');
    assert.doesNotMatch(home.text, /fmj-seasonal|seasonal\.js|seasonal\.css/, 'fully removed when disabled');
    assert.equal((await (await fetch(base + '/api/public/seasonal')).json()).christmas.active, false);

    r = await admin.call('PUT', '/api/admin/settings/seasonal/christmas', { snow: { intensity: 'blizzard' } });
    assert.equal(r.status, 400);
  });

  await t.test('scheduled activation outside the window keeps the site clean', async () => {
    const admin = await login(base);
    await admin.call('PUT', '/api/admin/settings/seasonal/christmas', { enabled: true, activationMode: 'scheduled', schedule: { start: '2020-01-01T00:00', end: '2020-01-02T00:00', repeatAnnually: false } });
    assert.doesNotMatch((await html(base, '/en/')).text, /id="fmj-seasonal"/);
    const st = (await admin.call('GET', '/api/admin/settings/seasonal/christmas')).body;
    assert.equal(st.status.active, false);
    assert.equal(st.status.timezone, 'America/Toronto');
  });

  await t.test('settings persist after an application restart', async () => {
    const admin = await login(base);
    await admin.call('PUT', '/api/admin/settings/seasonal/christmas', { enabled: true, activationMode: 'manual', snow: { intensity: 'light', size: 0.75, speed: 1, opacity: 0.85 }, greeting: { en: 'Happy holidays from FMJ!', fr: 'Joyeuses Fêtes de FMJ!' } });
    await srv.stop();
    srv = await start({ dirs });
    const s2 = await login(srv.base);
    const st = (await s2.call('GET', '/api/admin/settings/seasonal/christmas')).body.settings;
    assert.equal(st.snow.intensity, 'light');
    assert.equal(st.snow.size, 0.75);
    assert.equal(st.greeting.fr, 'Joyeuses Fêtes de FMJ!');
    assert.equal(st.activationMode, 'manual');
    // Reset to defaults
    const reset = await s2.call('POST', '/api/admin/settings/seasonal/christmas/reset');
    assert.equal(reset.body.settings.snow.intensity, 'medium');
    assert.equal(reset.body.settings.schedule.start, '2026-12-01T00:00');
  });
});

test('company events: seeded draft, CRUD, publishing, homepage, media', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const { base } = srv;
  const admin = await login(base);

  await t.test('initial Christmas event is seeded as a draft with 5 photos and the group dinner as cover, no date or location', async () => {
    const list = (await admin.call('GET', '/api/admin/events')).body.items;
    assert.equal(list.length, 1);
    const e = (await admin.call('GET', `/api/admin/events/${list[0].id}`)).body;
    assert.equal(e.status, 'draft');
    assert.equal(e.photo_permission_confirmed, false);
    assert.equal(e.event_date, null);
    assert.equal(e.location, null);
    assert.equal(e.event_year, 2026);
    assert.equal(e.translations.en.title, 'FMJ Transport — Christmas Celebration 2026');
    assert.equal(e.translations.fr.title, 'FMJ Transport — Célébration de Noël 2026');
    assert.equal(e.category.name_fr, "Célébrations d'entreprise");
    assert.equal(e.images.length, 5);
    assert.equal(e.cover.original_filename, 'christmas-2026-01-group-dinner.jpg');
    assert.ok(e.images.every(m => m.storage === 'local' && m.local_path.startsWith('events/christmas-2026/')));
    assert.ok(e.images.every(m => m.alt_en && m.alt_fr && m.width && m.bytes));
    // Draft is not public
    assert.equal((await html(base, `/en/events/${e.translations.en.slug}`)).status, 404);
    assert.doesNotMatch((await html(base, '/en/events')).text, /Christmas Celebration 2026/);
    // Admin preview works
    const prev = await fetch(`${base}/en/events/${e.translations.en.slug}?preview=1`, { headers: { cookie: admin.cookie } });
    assert.equal(prev.status, 200);
    assert.match(await prev.text(), /Draft preview/);
  });

  await t.test('publishing requires photo permission; then it appears on events and homepage in both languages', async () => {
    const [{ id }] = (await admin.call('GET', '/api/admin/events')).body.items;
    let r = await admin.call('POST', `/api/admin/events/${id}/status`, { status: 'published' });
    assert.equal(r.status, 422);
    r = await admin.call('PUT', `/api/admin/events/${id}`, { photo_permission_confirmed: true, event_date: '2026-12-06', location: 'Montréal' });
    assert.equal(r.status, 200);
    r = await admin.call('POST', `/api/admin/events/${id}/status`, { status: 'published' });
    assert.equal(r.status, 200);
    const e = r.body;
    const en = await html(base, '/en/events');
    const fr = await html(base, '/fr/evenements');
    assert.match(en.text, /FMJ Transport — Christmas Celebration 2026/);
    assert.match(fr.text, /FMJ Transport — Célébration de Noël 2026/);
    assert.match((await html(base, '/en/')).text, /Latest Company Events[\s\S]*Christmas Celebration 2026/);
    assert.match((await html(base, '/fr/')).text, /Derniers événements de l&#39;entreprise/);
    const detail = await html(base, `/fr/evenements/${e.translations.fr.slug}`);
    assert.equal(detail.status, 200);
    assert.match(detail.text, /data-gallery/);
    assert.equal((detail.text.match(/class="masonry__btn"/g) || []).length, 5);
    assert.match(detail.text, /id="evLightbox"/);
    assert.match(detail.text, /loading="lazy"/);
    assert.match(detail.text, /6 décembre 2026/);
    assert.match(detail.text, /hreflang="en-CA" href="[^"]*\/en\/events\/fmj-transport-christmas-celebration-2026"/);
    // Public API
    const api = await (await fetch(`${base}/api/public/events?lang=fr&featured=1`)).json();
    assert.equal(api.items[0].images.length, 5);
    assert.equal(api.items[0].cover.alt.startsWith("L'équipe"), true);
  });

  await t.test('create, edit, archive and delete events; delete keeps media', async () => {
    const cats = (await admin.call('GET', '/api/admin/event-categories')).body.items;
    let r = await admin.call('POST', '/api/admin/events', { translations: { en: { title: 'Summer BBQ' } } });
    assert.equal(r.status, 400, 'French title required');
    const fd = new FormData();
    fd.append('folder', 'events/summer-bbq');
    fd.append('files', new Blob([PHOTO], { type: 'image/jpeg' }), 'bbq.jpg');
    const up = await admin.call('POST', '/api/admin/media/upload', fd);
    assert.equal(up.status, 200);
    assert.equal(up.body.results[0].duplicate, true, 'same bytes as a seeded photo -> existing record reused');
    const mediaId = up.body.results[0].media.id;
    r = await admin.call('POST', '/api/admin/events', {
      category_id: cats[1].id, event_year: 2027, featured: true, photo_permission_confirmed: true,
      translations: { en: { title: 'Summer BBQ', description: 'Fun.' }, fr: { title: 'BBQ estival', description: 'Plaisir.' } },
      media: { images: [mediaId] },
    });
    assert.equal(r.status, 201);
    const id = r.body.id;
    assert.equal(r.body.cover.id, mediaId, 'first image becomes the cover');
    r = await admin.call('PUT', `/api/admin/events/${id}`, { translations: { en: { title: 'Summer BBQ 2027' } } });
    assert.equal(r.body.translations.en.title, 'Summer BBQ 2027');
    assert.equal(r.body.translations.fr.title, 'BBQ estival');
    await admin.call('POST', `/api/admin/events/${id}/status`, { status: 'published' });
    assert.match((await html(base, '/en/events')).text, /Summer BBQ 2027/);
    await admin.call('POST', `/api/admin/events/${id}/status`, { status: 'archived' });
    assert.doesNotMatch((await html(base, '/en/events')).text, /Summer BBQ 2027/);
    assert.equal((await admin.call('DELETE', `/api/admin/events/${id}`, {})).status, 400, 'needs confirmation');
    r = await admin.call('DELETE', `/api/admin/events/${id}`, { confirm: 'DELETE' });
    assert.equal(r.body.mediaKept, true);
    assert.equal((await admin.call('GET', `/api/admin/media/${mediaId}`)).status, 200);
  });

  await t.test('gallery order and cover can be changed', async () => {
    const [{ id }] = (await admin.call('GET', '/api/admin/events')).body.items;
    const e = (await admin.call('GET', `/api/admin/events/${id}`)).body;
    const ids = e.images.map(m => m.id).reverse();
    const r = await admin.call('PUT', `/api/admin/events/${id}/media`, { images: ids, cover_media_id: ids[0] });
    assert.deepEqual(r.body.images.map(m => m.id), ids);
    assert.equal(r.body.cover.id, ids[0]);
  });

  await t.test('uploads: local fallback, type validation, size limit, captions', async () => {
    const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 32), Buffer.from('\n%%EOF\n')]);
    let fd = new FormData();
    fd.append('files', new Blob([pdf], { type: 'application/pdf' }), 'program.pdf');
    let r = await admin.call('POST', '/api/admin/media/upload', fd);
    assert.equal(r.status, 200);
    const doc = r.body.results[0].media;
    assert.equal(doc.storage, 'local');
    assert.equal(doc.resource_type, 'document');
    assert.equal((await fetch(base + doc.url)).status, 200);

    fd = new FormData();
    fd.append('files', new Blob(['<?php echo 1; ?>'.padEnd(64, ' ')], { type: 'image/jpeg' }), 'evil.jpg');
    r = await admin.call('POST', '/api/admin/media/upload', fd);
    assert.equal(r.status, 415);

    fd = new FormData();
    fd.append('accept', 'image');
    fd.append('files', new Blob([pdf], { type: 'application/pdf' }), 'program2.pdf');
    r = await admin.call('POST', '/api/admin/media/upload', fd);
    assert.equal(r.status, 415, 'photo field refuses PDFs');

    r = await admin.call('PUT', `/api/admin/media/${doc.id}`, { caption_en: 'Evening program', caption_fr: 'Programme de la soirée' });
    assert.equal(r.body.caption_fr, 'Programme de la soirée');
  });

  await t.test('permanent media deletion needs explicit confirmation and respects usage', async () => {
    const [{ id }] = (await admin.call('GET', '/api/admin/events')).body.items;
    const e = (await admin.call('GET', `/api/admin/events/${id}`)).body;
    const m = e.images[4];
    assert.equal((await admin.call('DELETE', `/api/admin/media/${m.id}`, {})).status, 400);
    assert.equal((await admin.call('DELETE', `/api/admin/media/${m.id}`, { confirm: 'DELETE' })).status, 409);
    // V4: a file shown on the live website cannot be deleted, even with force; once the event is not published, force works.
    assert.equal((await admin.call('DELETE', `/api/admin/media/${m.id}`, { confirm: 'DELETE', force: true })).status, 409);
    await admin.call('POST', `/api/admin/events/${id}/status`, { status: 'draft' });
    const r = await admin.call('DELETE', `/api/admin/media/${m.id}`, { confirm: 'DELETE', force: true });
    await admin.call('POST', `/api/admin/events/${id}/status`, { status: 'published' });
    assert.equal(r.body.deleted, true);
    assert.equal((await admin.call('GET', `/api/admin/events/${id}`)).body.images.length, 4);
  });

  await t.test('navigation link is managed from the admin panel', async () => {
    assert.match((await html(base, '/en/')).text, /class="nav__link">Events</);
    await admin.call('PUT', '/api/admin/settings/navigation', { eventsLink: { enabled: false } });
    assert.doesNotMatch((await html(base, '/en/')).text, /class="nav__link">Events</);
    await admin.call('PUT', '/api/admin/settings/navigation', { eventsLink: { enabled: true, label_fr: 'Nos événements' } });
    assert.match((await html(base, '/fr/')).text, /Nos événements/);
  });
});

test('private storage is never served and security headers are set', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  fs.writeFileSync(path.join(srv.ctx.config.privateDir, 'resume.pdf'), '%PDF secret');
  for (const p of ['/private/resume.pdf', '/storage/private/resume.pdf', '/media/../private/resume.pdf', '/media/%2e%2e/private/resume.pdf']) {
    const r = await fetch(srv.base + p);
    assert.notEqual(r.status, 200, p);
  }
  const r = await fetch(srv.base + '/en/');
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});
