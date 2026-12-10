'use strict';
/* V4 website features: content manager, uploads, private files, forms, consent, legal pages, SEO, backups. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const sharp = require('sharp');
const { start, login, tmpDirs } = require('./helpers');
const S = require('../server/lib/security');

const html = async (base, p) => { const r = await fetch(base + p, { redirect: 'manual' }); return { status: r.status, text: await r.text(), headers: r.headers }; };
const oldToken = ctx => { const ts = (Date.now() - 5000).toString(36); return `${ts}.${S.hmac(ctx.key, 'form', ts)}`; };
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

/** Minimal ZIP writer (stored entries) to build DOCX test files. */
function zip(entries) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = Buffer.from(content), n = Buffer.from(name), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data); centrals.push(ch, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

async function upload(admin, name, buf, type, extra = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  fd.append('files', new Blob([buf], { type }), name);
  return admin.call('POST', '/api/admin/media/upload', fd);
}

test('content manager: CRUD, escaping, validation, revisions, slug redirects, trash, homepage order', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const a = await login(srv.base);
  // Seeded from the approved V3 content
  const services = (await a.call('GET', '/api/admin/content/services')).body.items;
  assert.equal(services.length, 4);
  assert.equal((await a.call('GET', '/api/admin/content/legal')).body.items.length, 4);
  assert.equal((await a.call('GET', '/api/admin/content/fleet')).body.items.length, 6);
  // Create with a script tag, a dangerous link and an unknown field
  let r = await a.call('POST', '/api/admin/content/services', { status: 'published', data: { title: { fr: '<script>alert(1)</script> Nivelage', en: 'Grading <b>x</b>' }, summary: { fr: 'Résumé', en: 'Summary' }, body: { fr: 'Texte [clic](javascript:alert(1)) et [ok](/fr/)', en: 'Body' }, evil: 'mass-assignment' } });
  assert.equal(r.status, 201);
  const id = r.body.id;
  assert.equal(r.body.data.evil, undefined, 'unknown fields are dropped');
  const list = await html(srv.base, '/fr/services');
  assert.match(list.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt; Nivelage/);
  assert.doesNotMatch(list.text, /<script>alert\(1\)/);
  const detail = await html(srv.base, `/fr/services/${r.body.slug_fr}`);
  assert.equal(detail.status, 200);
  assert.doesNotMatch(detail.text, /href="javascript:/i);
  assert.match(detail.text, /<a href="\/fr\/">ok<\/a>/);
  assert.equal((await a.call('POST', '/api/admin/content/pages', { data: { title: { fr: 'X', en: 'X' }, blocks: [{ type: 'button', label: { fr: 'a', en: 'a' }, href: 'javascript:alert(1)' }] } })).status, 400);
  // Revisions and rollback
  const oldSlug = r.body.slug_fr;
  await a.call('PUT', `/api/admin/content/item/${id}`, { data: { summary: { fr: 'Version 2', en: 'Version 2' } }, slug_fr: 'nivelage-de-chantier' });
  const item = (await a.call('GET', `/api/admin/content/item/${id}`)).body;
  assert.ok(item.revisions.length >= 2);
  // The old address now redirects permanently
  const red = await html(srv.base, `/fr/services/${oldSlug}`);
  assert.equal(red.status, 301);
  assert.match(red.headers.get('location'), /\/fr\/services\/nivelage-de-chantier$/);
  const first = item.revisions[item.revisions.length - 1];
  assert.equal((await a.call('POST', `/api/admin/revisions/${first.id}/restore`)).status, 200);
  assert.equal((await a.call('GET', `/api/admin/content/item/${id}`)).body.data.summary.fr, 'Résumé');
  // Trash and restore
  assert.equal((await a.call('DELETE', `/api/admin/content/item/${id}`)).status, 200);
  assert.equal((await html(srv.base, '/fr/services/nivelage-de-chantier')).status, 404);
  assert.equal((await a.call('POST', `/api/admin/content/item/${id}/restore`)).status, 200);
  // System legal pages cannot be deleted; theme colours must stay readable
  const legal = (await a.call('GET', '/api/admin/content/legal')).body.items[0];
  assert.notEqual((await a.call('DELETE', `/api/admin/content/item/${legal.id}`)).status, 200);
  assert.equal((await a.call('PUT', '/api/admin/content/settings/theme', { data: { red: '#ffff00' } })).status, 400);
  // Homepage section order
  const secs = (await a.call('GET', '/api/admin/content/home-sections')).body.items;
  const reordered = [secs.find(s => s.key === 'hero'), secs.find(s => s.key === 'quote'), ...secs.filter(s => !['hero', 'quote'].includes(s.key))];
  await a.call('PUT', '/api/admin/content/home-sections', { items: reordered });
  const home = (await html(srv.base, '/fr/')).text;
  assert.ok(home.indexOf('id="quote"') < home.indexOf('id="services"'), 'quote section moved above services');
  // Homepage text edit shows on the site
  await a.call('PUT', '/api/admin/content/settings/home', { data: { hero_lead: { fr: 'Nouveau texte FR', en: 'New EN text' } } });
  assert.match((await html(srv.base, '/en/')).text, /New EN text/);
  // Every change is in the activity log
  const actions = srv.ctx.db.prepare('SELECT DISTINCT action FROM audit_log').all().map(x => x.action);
  for (const x of ['content.create', 'content.update', 'content.rollback', 'content.trash', 'content.restore']) assert.ok(actions.some(y => y.startsWith(x)), `${x} in ${actions}`);
});

test('uploads: metadata stripped, responsive sizes, dangerous files refused, safe names', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const a = await login(srv.base);
  const jpg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#c00' } }).jpeg().withExif({ IFD0: { Copyright: 'SECRET-OWNER', Artist: 'Someone' } }).toBuffer();
  assert.ok((await sharp(jpg).metadata()).exif, 'test image has EXIF');
  let r = await upload(a, '../../../etc/passwd photo.JPG', jpg, 'image/jpeg');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const m = r.body.results[0].media;
  assert.ok(!m.local_path.includes('..'));
  assert.match(m.local_path, /^[a-z0-9/_-]+\.[a-z]+$/);
  const stored = fs.readFileSync(path.join(srv.ctx.config.publicMediaDir, m.local_path));
  assert.equal((await sharp(stored).metadata()).exif, undefined, 'EXIF removed');
  assert.doesNotMatch(stored.toString('latin1'), /SECRET-OWNER/);
  const full = (await a.call('GET', `/api/admin/media/${m.id}`)).body;
  assert.ok(full.hasVariants, 'responsive WebP sizes created');
  assert.match(full.srcset, /480w/);
  // Refused files
  const cases = [
    ['evil.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'image/svg+xml'],
    ['evil2.svg', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>', 'image/svg+xml'],
    ['app.jpg', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(100)]), 'image/jpeg'],
    ['script.pdf', Buffer.from('%PDF-1.4\n<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\n%%EOF'), 'application/pdf'],
    ['page.html', '<html><script>alert(1)</script></html>', 'text/html'],
    ['run.exe.txt', Buffer.concat([Buffer.from('MZ\x90\x00'), Buffer.alloc(64)]), 'text/plain'],
    ['macro.docx', zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': '<w:document/>', 'word/vbaProject.bin': 'x' }), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['clip.mov', Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypqt  '), Buffer.alloc(40)]), 'video/quicktime'],
  ];
  for (const [name, body, type] of cases) {
    r = await upload(a, name, Buffer.from(body), type);
    assert.ok(r.status >= 400 && r.status < 500, `${name} refused (got ${r.status})`);
  }
  // Allowed documents
  const docx = zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': '<w:document/>' });
  assert.equal((await upload(a, 'Programme.docx', docx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).status, 200);
  assert.equal((await upload(a, 'notes.txt', Buffer.from('Bonjour, ceci est un texte.\n'), 'text/plain')).status, 200);
  const pdf = (await upload(a, 'flyer.pdf', PDF, 'application/pdf')).body.results[0].media;
  const served = await fetch(srv.base + pdf.url);
  assert.match(served.headers.get('content-disposition'), /attachment/);
  assert.match(served.headers.get('content-security-policy'), /sandbox/);
  // Replace keeps the ID; archive refused while used live
  const jpg2 = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#00c' } }).png().toBuffer();
  const fd = new FormData(); fd.append('file', new Blob([jpg2], { type: 'image/png' }), 'new.png');
  r = await a.call('POST', `/api/admin/media/${m.id}/replace`, fd);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await a.call('GET', `/api/admin/media/${m.id}`)).body.id, m.id);
  const svc = (await a.call('GET', '/api/admin/content/services')).body.items[0];
  await a.call('PUT', `/api/admin/content/item/${svc.id}`, { data: { image: m.id } });
  assert.equal((await a.call('PUT', `/api/admin/media/${m.id}`, { archived: true })).status, 409);
  assert.equal((await a.call('DELETE', `/api/admin/media/${m.id}`, { confirm: 'DELETE', force: true })).status, 409);
  assert.equal((await fetch(`${srv.base}/api/admin/media/${m.id}/download`, { headers: { cookie: a.cookie } })).status, 200);
});

test('forms: quote requests and applications are stored privately; personal information can be exported and deleted', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const { base, ctx } = srv;
  // No JavaScript: plain form post shows a thank-you page
  let r = await fetch(`${base}/forms/quote`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ lang: 'fr', ft: oldToken(ctx), name: 'Jean Client', phone: '514-555-0100', email: 'Jean@Example.com', service: 'Excavation', details: 'Besoin de 3 camions' }) });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Merci/);
  // Too fast (bot) and honeypot
  r = await fetch(`${base}/forms/quote`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-requested-with': 'fetch' }, body: new URLSearchParams({ lang: 'en', ft: ctx.publicRouter ? `${Date.now().toString(36)}.${S.hmac(ctx.key, 'form', Date.now().toString(36))}` : '', name: 'Bot', phone: '1', email: 'b@b.co', service: 'x', details: 'y' }) });
  assert.equal(r.status, 400);
  // Application with résumé
  const fd = new FormData();
  for (const [k, v] of Object.entries({ lang: 'en', ft: oldToken(ctx), name: 'Alex Driver', phone: '438-555-0101', email: 'alex@example.com', message: 'Class 1, 10 years' })) fd.append(k, v);
  fd.append('resume', new Blob([PDF], { type: 'application/pdf' }), 'CV Alex.pdf');
  r = await fetch(`${base}/forms/apply`, { method: 'POST', body: fd, headers: { 'x-requested-with': 'fetch' } });
  assert.equal(r.status, 200, await r.clone().text());
  const files = fs.readdirSync(path.join(ctx.config.privateDir, 'applications'), { recursive: true }).filter(f => f.endsWith('.pdf'));
  assert.equal(files.length, 1);
  assert.ok(!fs.existsSync(path.join(ctx.config.publicMediaDir, files[0])));
  assert.notEqual((await fetch(`${base}/media/../private/applications/${files[0]}`)).status, 200);
  const a = await login(base);
  const list = (await a.call('GET', '/api/admin/requests')).body;
  assert.equal(list.total, 2);
  const app = list.items.find(s => s.type === 'career');
  assert.equal(app.email, 'alex@example.com');
  assert.equal((await fetch(`${base}/api/admin/requests/files/${app.files[0].id}`)).status, 401, 'anonymous download refused');
  const dl = await fetch(`${base}/api/admin/requests/files/${app.files[0].id}`, { headers: { cookie: a.cookie } });
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get('cache-control'), 'no-store');
  // Correction, export, deletion with history (no personal details kept in the history)
  const quote = list.items.find(s => s.type === 'quote');
  assert.equal(quote.email, 'jean@example.com');
  assert.equal((await a.call('PUT', `/api/admin/requests/${quote.id}`, { phone: '514-555-0199', status: 'in-progress' })).status, 200);
  const exp = await a.call('POST', '/api/admin/privacy/export', { email: 'jean@example.com' });
  assert.equal(exp.body.submissions.length, 1);
  assert.equal(exp.body.submissions[0].phone, '514-555-0199');
  assert.equal((await a.call('DELETE', `/api/admin/requests/${app.id}`, { confirm: 'DELETE', method: 'request', reason: 'Asked by the person' })).status, 200);
  assert.equal(fs.readdirSync(path.join(ctx.config.privateDir, 'applications'), { recursive: true }).filter(f => f.endsWith('.pdf')).length, 0, 'résumé file deleted');
  const hist = JSON.stringify((await a.call('GET', '/api/admin/privacy/deletions')).body.items);
  assert.doesNotMatch(hist, /alex@example\.com|Alex Driver/);
  // Views and downloads of personal information are logged
  assert.ok(ctx.db.prepare("SELECT 1 FROM audit_log WHERE action = 'submissions.file_download'").get());
  // Retention: nothing is deleted while no period is set
  assert.deepEqual((await a.call('POST', '/api/admin/privacy/purge')).body.quote, 0);
});

test('cookie consent: nothing optional before consent, integrations only by ID, records without IP', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const a = await login(srv.base);
  let page = (await html(srv.base, '/fr/')).text;
  assert.doesNotMatch(page, /googletagmanager|connect\.facebook|<iframe[^>]+maps\.google/);
  assert.match(page, /data-consent-embed="thirdparty"/);
  assert.match(page, /data-consent-open>Préférences de témoins/);
  assert.match((await html(srv.base, '/en/')).text, /data-consent-open>Cookie Settings/);
  const cfg = JSON.parse(page.match(/<script type="application\/json" id="fmj-consent-config">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(cfg.categories.map(c => c.key), ['essential', 'functional', 'analytics', 'marketing', 'thirdparty']);
  assert.equal(cfg.integrations.ga4, null);
  // Only IDs are accepted, never script code
  assert.equal((await a.call('PUT', '/api/admin/privacy/consent', { integrations: { ga4: { enabled: true, id: '<script>alert(1)</script>' } } })).status, 400);
  assert.equal((await a.call('PUT', '/api/admin/privacy/consent', { integrations: { ga4: { enabled: true, id: 'G-ABC1234567' } } })).status, 200);
  const r = await fetch(`${srv.base}/fr/`);
  page = await r.text();
  assert.doesNotMatch(page, /<script[^>]+googletagmanager/, 'GA is not in the page: consent.js loads it only after consent');
  assert.match(r.headers.get('content-security-policy'), /script-src 'self' https:\/\/www\.googletagmanager\.com/);
  assert.equal(JSON.parse(page.match(/id="fmj-consent-config">([\s\S]*?)<\/script>/)[1]).integrations.ga4, 'G-ABC1234567');
  // Version bump
  const v = await a.call('POST', '/api/admin/privacy/consent/version', {});
  assert.equal(v.body.version, '1.1');
  // Consent record: random ID only
  const rec = await fetch(`${srv.base}/api/public/consent`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ consent_id: 'a'.repeat(32), version: '1.1', action: 'reject-all', categories: { analytics: false } }) });
  assert.equal(rec.status, 200);
  const row = srv.ctx.db.prepare('SELECT * FROM consent_records').get();
  assert.deepEqual(Object.keys(row).filter(k => /ip|user_agent|email/.test(k)), []);
  assert.equal((await fetch(`${srv.base}/api/public/consent`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ consent_id: 'x', action: 'nope' }) })).status, 400);
  // Admin preview mode is noindex and never shown to visitors
  assert.match((await html(srv.base, '/fr/?consent_preview=1')).text, /"forceBanner":false/);
});

test('legal pages: bilingual, filled from settings without invented facts, editable with versions', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const a = await login(srv.base);
  for (const p of ['/fr/politique-de-confidentialite', '/en/privacy-policy', '/fr/politique-relative-aux-temoins', '/en/cookie-policy', '/fr/conditions-utilisation', '/en/terms-of-use', '/fr/accessibilite', '/en/accessibility']) {
    const r = await html(srv.base, p);
    assert.equal(r.status, 200, p);
    assert.doesNotMatch(r.text, /\{\{\w+\}\}/, `${p}: no unfilled placeholder`);
    assert.match(r.text, /hreflang="fr-CA"/);
  }
  const pp = (await html(srv.base, '/fr/politique-de-confidentialite')).text;
  assert.match(pp, /180 Rue Authier/);
  assert.match(pp, /pro@fmjtransport\.ca/);
  // With no officer named, the Law 25 default is used rather than an invented name.
  assert.match(pp, /plus haute autorit/i);
  await a.call('PUT', '/api/admin/privacy/settings', { officer_name: 'Responsable Test', officer_email: 'privacy@fmjtransport.ca', retention_quote_months: 24 });
  const pp2 = (await html(srv.base, '/en/privacy-policy')).text;
  assert.match(pp2, /Responsable Test/);
  assert.match(pp2, /24 months/);
  const legal = (await a.call('GET', '/api/admin/content/legal')).body.items.find(l => l.system_key === 'privacy');
  await a.call('PUT', `/api/admin/content/item/${legal.id}`, { data: { version: '1.1', approved: true } });
  assert.match((await html(srv.base, '/en/privacy-policy')).text, /1\.1/);
  // Drafts are not public
  await a.call('POST', `/api/admin/content/item/${legal.id}/status`, { status: 'draft' });
  assert.equal((await html(srv.base, '/en/privacy-policy')).status, 404);
});

test('SEO: canonical, hreflang, structured data without invented facts, robots and sitemap follow the environment', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  let page = (await html(srv.base, '/fr/')).text;
  assert.match(page, /<html lang="fr-CA"/);
  assert.match(page, /<link rel="canonical" href="http:\/\/localhost:3000\/fr\/">/);
  assert.match(page, /hreflang="en-CA" href="http:\/\/localhost:3000\/en\/"/);
  assert.match(page, /hreflang="x-default" href="http:\/\/localhost:3000\/fr\/"/);
  assert.match(page, /<meta name="robots" content="noindex/);
  const ld = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const graph = JSON.stringify(ld);
  assert.match(graph, /"@type":\["?MovingCompany|LocalBusiness/);
  assert.match(graph, /H4M 2C6/);
  assert.match(graph, /\+14388897399|\+1-438-889-7399/);
  assert.doesNotMatch(graph, /aggregateRating|reviewCount|ratingValue/, 'no ratings in structured data');
  assert.doesNotMatch(graph, /openingHours/, 'no hours unless confirmed');
  assert.match(graph, /2009/);
  // Non-production: everything blocked
  assert.match((await html(srv.base, '/robots.txt')).text, /Disallow: \//);
  // Sitemap has alternates
  const sm = (await html(srv.base, '/sitemap.xml')).text;
  assert.match(sm, /<xhtml:link rel="alternate" hreflang="fr-CA"/);
  assert.match(sm, /\/fr\/politique-de-confidentialite/);
  // '/' sends French visitors to /fr/
  assert.equal((await html(srv.base, '/')).headers.get('location'), '/fr/');
  await srv.stop();

  // Production on the approved domain with launch approval: indexable
  const prod = await start({ env: { NODE_ENV: 'production', SITE_URL: 'https://fmj-transport.ca', COOKIE_SECURE: 'false', ADMIN_PASSWORD: '' } });
  t.after(() => prod.stop());
  prod.ctx.settings.set('indexing', { allow: true });
  const robots = (await html(prod.base, '/robots.txt')).text;
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Sitemap: https:\/\/fmj-transport\.ca\/sitemap\.xml/);
  page = await html(prod.base, '/fr/');
  assert.doesNotMatch(page.text, /noindex/);
  assert.equal(page.headers.get('x-robots-tag'), null);
  assert.match(page.text, /<link rel="canonical" href="https:\/\/fmj-transport\.ca\/fr\/">/);
  assert.doesNotMatch(page.text, /fmjtransport\.ca\/fr/, 'the email domain is never used as the website address');
  prod.ctx.settings.set('indexing', { allow: false });
  assert.match((await html(prod.base, '/robots.txt')).text, /Disallow: \//);
});

test('SEO checks and readiness report real problems', async t => {
  const srv = await start();
  t.after(() => srv.stop());
  const a = await login(srv.base);
  const c = (await a.call('GET', '/api/admin/seo/checks')).body;
  assert.ok(c.pages.length > 10);
  assert.ok(c.issues.some(i => i.type === 'social'), 'generic Facebook link flagged');
  const rd = (await a.call('GET', '/api/admin/system/readiness')).body;
  const byLabel = Object.fromEntries(rd.checks.map(x => [x.label, x]));
  assert.equal(byLabel['Database connection and integrity'].status, 'ok');
  assert.equal(byLabel['Temporary or test accounts'].status, 'warn', 'test.local admin flagged');
  assert.equal(byLabel['AI / chatbot'].status, 'info');
  assert.equal(byLabel['Search engine indexing'].status, 'info');
});

test('backups: consistent archive, verification on an isolated copy, tamper detection, staged restore', async t => {
  const dirs = tmpDirs();
  let srv = await start({ dirs });
  let a = await login(srv.base);
  await a.call('PUT', '/api/admin/content/settings/home', { data: { hero_lead: { fr: 'Avant la sauvegarde', en: 'Before backup' } } });
  const b = (await a.call('POST', '/api/admin/backups', {})).body;
  assert.equal(b.status, 'ok');
  const v = (await a.call('POST', `/api/admin/backups/${b.id}/verify`)).body;
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.integrity, 'ok');
  assert.ok(v.counts.media >= 5);
  // Tampered copy fails verification
  const file = path.join(srv.ctx.config.backupDir, b.file);
  const tampered = path.join(srv.ctx.config.backupDir, b.file.replace('manual', 'tampered'));
  const raw = zlib.gunzipSync(fs.readFileSync(file));
  const at = raw.indexOf(Buffer.from('SQLite format 3'));
  raw[at + 5000] ^= 0xff;
  fs.writeFileSync(tampered, zlib.gzipSync(raw));
  const tb = srv.ctx.db.prepare("INSERT INTO backups (file, kind, bytes, status) VALUES (?, 'manual', 1, 'ok')").run(path.basename(tampered)).lastInsertRowid;
  assert.equal((await a.call('POST', `/api/admin/backups/${tb}/verify`)).body.ok, false);
  // Change content, then restore the backup
  await a.call('PUT', '/api/admin/content/settings/home', { data: { hero_lead: { fr: 'Après', en: 'After backup' } } });
  assert.equal((await a.call('POST', `/api/admin/backups/${b.id}/restore`, {})).status, 400, 'needs RESTORE confirmation');
  const st = await a.call('POST', `/api/admin/backups/${b.id}/restore`, { confirm: 'RESTORE' });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  await srv.stop();
  srv = await start({ dirs });
  t.after(() => srv.stop());
  assert.match((await html(srv.base, '/en/')).text, /Before backup/);
  assert.ok(fs.readdirSync(dirs.dataDir).some(f => f.startsWith('pre-restore-')), 'previous data kept aside');
  a = await login(srv.base);
  assert.equal((await a.call('GET', '/api/admin/events')).body.items.length, 1);
});
