'use strict';
/** CMS routes: collections, singletons (homepage, company, footer, forms, theme, SEO), section order, revisions, trash, redirects, SEO checks, search. */
const express = require('express');
const { HOME_SECTION_LABELS, SEO_FIELDS } = require('../lib/schemas');
const { cleanLink } = require('../lib/content');

// Which permission edits which part of the CMS.
const COLLECTION_PERMISSION = { legal: 'legal:write' };
const SINGLETON_PERMISSION = { seo: 'seo:write', theme: 'settings:write', company: 'settings:write', forms: 'settings:write' };

function contentRoutes(ctx) {
  const { auth, content, audit, db, settings, site, events, media, privacy, config, uiText } = ctx;
  const r = express.Router();
  const P = auth.requirePermission;
  const can = (req, p) => req.user.permissions.includes(p);
  const collPerm = c => COLLECTION_PERMISSION[c] || 'content:write';
  const needColl = (req, res, next) => (can(req, collPerm(req.params.collection || req.item?.collection)) ? next() : res.status(403).json({ error: 'You do not have permission for this action' }));
  const loadItem = (req, _res, next) => { req.item = content.get(req.params.id); next(); };

  // ---------- Schemas (the admin builds its forms from these) ----------
  r.get('/content/schemas', (_req, res) => res.json({ collections: content.COLLECTIONS, singletons: content.SINGLETONS, blocks: content.BLOCKS, homeSections: HOME_SECTION_LABELS }));

  // ---------- Singletons ----------
  r.get('/content/settings/:name', (req, res) => res.json({ data: content.getSingleton(req.params.name), revisions: content.listRevisions('settings', req.params.name), completeness: content.completeness(content.SINGLETONS[req.params.name].fields, content.getSingleton(req.params.name)) }));
  r.put('/content/settings/:name', (req, res, next) => P(SINGLETON_PERMISSION[req.params.name] || 'content:write')(req, res, next), (req, res) => {
    res.json({ data: content.saveSingleton(req.params.name, req.body?.data || {}, req.user) });
  });

  // ---------- Website text & labels (buttons, form labels, short messages) ----------
  r.get('/ui-text', (_req, res) => res.json({ items: uiText.list() }));
  r.put('/ui-text', P('content:write'), (req, res) => res.json(uiText.save(req.body?.values, req.user)));

  // ---------- Homepage section order ----------
  r.get('/content/home-sections', (_req, res) => res.json({ items: content.getHomeSections(), labels: HOME_SECTION_LABELS }));
  r.put('/content/home-sections', P('content:write'), (req, res) => res.json({ items: content.saveHomeSections(req.body?.items, req.user) }));

  // ---------- Collections ----------
  r.get('/content/:collection', (req, res) => res.json({ items: content.list(req.params.collection, { status: req.query.status, deleted: req.query.trash === '1', q: req.query.q }), schema: content.COLLECTIONS[req.params.collection] }));
  r.post('/content/:collection', needColl, (req, res) => res.status(201).json(content.create(req.params.collection, req.body || {}, req.user, { status: req.body?.status })));
  r.put('/content/:collection/order', needColl, (req, res) => res.json({ items: content.reorder(req.params.collection, req.body?.items, req.user) }));
  r.get('/content/item/:id', loadItem, (req, res) => res.json({ ...req.item, revisions: content.listRevisions('content', req.item.id), previewUrl: previewUrl(req.item) }));
  r.put('/content/item/:id', loadItem, needColl, (req, res) => res.json(content.update(req.params.id, req.body || {}, req.user)));
  r.post('/content/item/:id/status', loadItem, needColl, (req, res) => res.json(content.setStatus(req.params.id, req.body?.status, req.user)));
  r.post('/content/item/:id/duplicate', loadItem, needColl, (req, res) => res.status(201).json(content.duplicate(req.params.id, req.user)));
  r.delete('/content/item/:id', loadItem, needColl, (req, res) => res.json(content.softDelete(req.params.id, req.user)));
  r.post('/content/item/:id/restore', loadItem, needColl, (req, res) => res.json(content.restore(req.params.id, req.user)));
  r.delete('/content/item/:id/permanent', loadItem, needColl, (req, res) => res.json(content.destroy(req.params.id, req.body?.confirm, req.user)));

  function previewUrl(it) {
    const c = content.COLLECTIONS[it.collection];
    if (!c.routes || !it.slug_fr) return null;
    return { fr: `${c.routes.fr}${encodeURIComponent(it.slug_fr)}?preview=1`, en: `${c.routes.en}${encodeURIComponent(it.slug_en)}?preview=1` };
  }

  // ---------- Revisions ----------
  r.get('/revisions/:id', (req, res) => {
    const rev = content.getRevision(req.params.id);
    if (!rev) return res.status(404).json({ error: 'Revision not found' });
    res.json({ ...rev, data: JSON.parse(rev.data_json), data_json: undefined });
  });
  r.post('/revisions/:id/restore', (req, res) => {
    const rev = content.getRevision(req.params.id);
    if (!rev) return res.status(404).json({ error: 'Revision not found' });
    const perm = rev.entity === 'settings' ? (SINGLETON_PERMISSION[rev.entity_id] || 'content:write') : collPerm(content.get(rev.entity_id).collection);
    if (!can(req, perm)) return res.status(403).json({ error: 'You do not have permission for this action' });
    res.json(content.rollback(rev.id, req.user));
  });

  // ---------- Redirects ----------
  r.get('/redirects', (_req, res) => res.json({ items: db.prepare('SELECT * FROM redirects ORDER BY auto, from_path').all() }));
  r.post('/redirects', P('seo:write'), (req, res) => {
    const from = String(req.body?.from_path || '').trim();
    const to = cleanLink(req.body?.to_path);
    const code = [301, 302, 308].includes(Number(req.body?.code)) ? Number(req.body.code) : 301;
    if (!/^\/(?![/\\])[^\s?#]{0,300}$/.test(from) || /^\/(admin|api|media|assets|fonts|css|js)(\/|$)/.test(from)) return res.status(400).json({ error: 'The old address must be a path on this site, like /old-page (not /admin, /api or files).' });
    if (!to || to.startsWith('#') || /^(mailto|tel):/.test(to)) return res.status(400).json({ error: 'The new address must be a path like /fr/services or a full https:// address.' });
    if (to === from) return res.status(400).json({ error: 'The old and new addresses are the same.' });
    db.prepare('INSERT INTO redirects (from_path, to_path, code) VALUES (?, ?, ?) ON CONFLICT(from_path) DO UPDATE SET to_path = excluded.to_path, code = excluded.code, auto = 0').run(from, to, code);
    audit.log('seo.redirect_save', { req, details: { from, to, code } });
    res.status(201).json({ items: db.prepare('SELECT * FROM redirects ORDER BY auto, from_path').all() });
  });
  r.delete('/redirects/:id', P('seo:write'), (req, res) => {
    db.prepare('DELETE FROM redirects WHERE id = ?').run(Number(req.params.id));
    audit.log('seo.redirect_delete', { req, entity: 'redirect', id: req.params.id });
    res.json({ deleted: true });
  });

  // ---------- Search indexing switch (launch approval) ----------
  r.get('/seo/indexing', (_req, res) => res.json(indexingStatus()));
  r.put('/seo/indexing', P('seo:write'), P('settings:write'), auth.requireRecentAuth(10), (req, res) => {
    const allow = req.body?.allow === true;
    settings.set('indexing', { allow, changed_at: new Date().toISOString(), by: req.user.email }, req.user.id);
    audit.log(allow ? 'seo.indexing_on' : 'seo.indexing_off', { req });
    res.json(indexingStatus());
  });
  function indexingStatus() {
    const s = settings.get('indexing') || { allow: false };
    return {
      allowSetting: Boolean(s.allow), changedAt: s.changed_at || null, changedBy: s.by || null, effective: site.indexable(),
      conditions: [
        { ok: config.isProd, label: 'NODE_ENV is production' },
        { ok: config.siteUrl === config.canonicalUrl, label: `SITE_URL (${config.siteUrl}) matches the approved domain (${config.canonicalUrl})` },
        { ok: !/localhost|127\.0\.0\.1/.test(config.siteUrl), label: 'Not a localhost address' },
        { ok: Boolean(s.allow), label: 'Indexing switched on by an administrator (launch approved)' },
      ],
    };
  }

  // ---------- SEO checks (internal quality checks, not Google rankings) ----------
  r.get('/seo/checks', (_req, res) => res.json(seoChecks()));
  function seoChecks() {
    const L = content.L;
    const pages = [];
    const seo = content.getSingleton('seo');
    const push = (label, lang, url, title, description, extra = {}) => pages.push({ label, lang, url, title: title || '', description: description || '', ...extra });
    for (const lang of ['fr', 'en']) {
      push('Homepage', lang, `/${lang}/`, L(seo.home_title, lang), L(seo.home_description, lang), { og: true });
      push('Services', lang, site.ROUTES.services[lang], L(seo.services_title, lang), L(seo.services_description, lang), { og: true });
      push('Fleet', lang, site.ROUTES.fleet[lang], L(seo.fleet_title, lang), L(seo.fleet_description, lang), { og: true });
      push('Careers', lang, site.ROUTES.careers[lang], L(seo.careers_title, lang), L(seo.careers_description, lang), { og: true });
      push('Events', lang, lang === 'fr' ? '/fr/evenements' : '/en/events', L(seo.events_title, lang), L(seo.events_description, lang), { og: true });
      for (const coll of ['services', 'jobs', 'pages', 'legal']) {
        for (const it of content.listPublic(coll)) {
          if (coll === 'services' && !L(it.data.body, lang)) continue;
          const route = content.COLLECTIONS[coll].routes[lang];
          push(`${content.COLLECTIONS[coll].singular}: ${L(it.data.title, lang)}`, lang, `${route}${it[`slug_${lang}`]}`, L(it.data.seo_title, lang) || L(it.data.title, lang), L(it.data.seo_description, lang) || L(it.data.summary, lang) || L(it.data.intro, lang), { og: Boolean(it.data.og_image || it.data.image), id: it.id, collection: coll, explicitTitle: Boolean(L(it.data.seo_title, lang)), explicitDesc: Boolean(L(it.data.seo_description, lang)) });
        }
      }
      for (const e of events.listPublished(lang, { limit: 200 })) push(`Event: ${e.title}`, lang, `${lang === 'fr' ? '/fr/evenements' : '/en/events'}/${e.slug}`, e.seoTitle, e.seoDescription, { og: Boolean(e.cover), eventId: e.id });
    }
    const issues = [];
    const add = (severity, type, message, page) => issues.push({ severity, type, message, url: page?.url, lang: page?.lang, id: page?.id, collection: page?.collection });
    for (const p of pages) {
      if (!p.title) add('error', 'missing-title', `${p.label} (${p.lang.toUpperCase()}) has no SEO title`, p);
      else if (p.title.length > 65) add('warning', 'long-title', `${p.label} (${p.lang.toUpperCase()}): title is ${p.title.length} characters (Google usually shows about 60)`, p);
      if (!p.description) add('error', 'missing-description', `${p.label} (${p.lang.toUpperCase()}) has no meta description`, p);
      else if (p.description.length < 70) add('warning', 'short-description', `${p.label} (${p.lang.toUpperCase()}): description is short (${p.description.length} characters)`, p);
      else if (p.description.length > 165) add('warning', 'long-description', `${p.label} (${p.lang.toUpperCase()}): description is ${p.description.length} characters (about 160 is shown)`, p);
      if (!p.og && !seo.default_og_image) add('warning', 'missing-og-image', `${p.label} (${p.lang.toUpperCase()}) has no social sharing image`, p);
    }
    const dup = (key, type, what) => {
      const seen = {};
      for (const p of pages) if (p[key]) (seen[`${p.lang}|${p[key]}`] = seen[`${p.lang}|${p[key]}`] || []).push(p);
      for (const list of Object.values(seen)) if (list.length > 1) add('warning', type, `Duplicate ${what} on ${list.length} pages: "${list[0][key].slice(0, 70)}" (${list.map(x => x.url).join(', ')})`, list[0]);
    };
    dup('title', 'duplicate-title', 'title'); dup('description', 'duplicate-description', 'description');
    // Images without alternative text used on the website
    const used = db.prepare(`SELECT DISTINCT m.id, m.original_filename, m.alt_en, m.alt_fr FROM media m WHERE m.resource_type = 'image' AND (m.alt_en = '' OR m.alt_fr = '') AND (
      m.id IN (SELECT media_id FROM media_refs) OR m.id IN (SELECT media_id FROM event_media) OR m.id IN (SELECT cover_media_id FROM company_events WHERE cover_media_id IS NOT NULL) OR m.id IN (SELECT logo_media_id FROM clients WHERE logo_media_id IS NOT NULL))`).all();
    for (const m of used) add('warning', 'missing-alt', `Image "${m.original_filename}" is missing alternative text (${!m.alt_en && !m.alt_fr ? 'EN and FR' : !m.alt_en ? 'EN' : 'FR'})`, { url: `#/media?id=${m.id}` });
    // Missing translations in published content
    for (const coll of Object.keys(content.COLLECTIONS)) {
      for (const it of content.listPublic(coll)) {
        if (it.completeness && it.completeness.percent < 100) add('warning', 'missing-translation', `${content.COLLECTIONS[coll].label}: "${L(it.data[content.COLLECTIONS[coll].titleField], 'en') || L(it.data[content.COLLECTIONS[coll].titleField], 'fr')}" is missing ${it.completeness.missing.slice(0, 3).join(', ')}${it.completeness.missing.length > 3 ? '…' : ''}`, { id: it.id, collection: coll });
      }
    }
    for (const name of Object.keys(content.SINGLETONS)) {
      const c = content.completeness(content.SINGLETONS[name].fields, content.getSingleton(name));
      if (c.percent < 100) add('warning', 'missing-translation', `${content.SINGLETONS[name].label}: missing ${c.missing.slice(0, 3).join(', ')}${c.missing.length > 3 ? '…' : ''}`, { url: `#/content/${name}` });
    }
    // Broken internal links (navigation, buttons and content links)
    const known = new Set(['/fr/', '/en/', ...ctx.publicRouter.sitemapUrls().flatMap(u => [u.fr, u.en]).filter(Boolean)]);
    db.prepare('SELECT from_path FROM redirects').all().forEach(x => known.add(x.from_path));
    const linkSources = [];
    const nav = site.navTree('fr', true).links.concat(site.navTree('en', true).links);
    for (const n of nav) linkSources.push({ where: `Navigation "${n.label}"`, href: n.href });
    for (const it of content.list('pages').concat(content.list('services'), content.list('jobs'), content.list('legal'))) {
      const json = JSON.stringify(it.data);
      for (const m of json.matchAll(/"href":"(\/[^"#?]*)/g)) linkSources.push({ where: `${content.COLLECTIONS[it.collection].singular} #${it.id}`, href: m[1] });
      for (const m of json.matchAll(/\]\((\/[^)#?\s]*)/g)) linkSources.push({ where: `${content.COLLECTIONS[it.collection].singular} #${it.id}`, href: m[1] });
    }
    for (const l of linkSources) {
      if (!l.href || !l.href.startsWith('/') || l.href.startsWith('/media/') || l.href.startsWith('/assets/')) continue;
      const pathOnly = decodeURIComponent(l.href.split('#')[0].split('?')[0]);
      if (!known.has(pathOnly) && !known.has(encodeURI(pathOnly))) add('error', 'broken-link', `${l.where} links to ${pathOnly}, which is not a published page`, { url: pathOnly });
    }
    // Canonical / domain configuration
    if (!config.siteUrl.startsWith('https://')) add(config.isProd ? 'error' : 'info', 'canonical', `Canonical URLs use ${config.siteUrl}. In production set SITE_URL=${config.canonicalUrl}.`);
    else if (config.siteUrl !== config.canonicalUrl) add('warning', 'canonical', `SITE_URL (${config.siteUrl}) differs from the approved domain ${config.canonicalUrl}.`);
    const fb = (content.getSingleton('company').social || []).find(s => /^https:\/\/www\.facebook\.com\/?$/.test(s.url));
    if (fb) add('warning', 'social', 'The Facebook link points to facebook.com, not to the FMJ Transport page. Update it in Company information › Social media.', { url: '#/content/company' });
    return { pages, issues, summary: { errors: issues.filter(i => i.severity === 'error').length, warnings: issues.filter(i => i.severity === 'warning').length }, note: 'These are internal checks of the website configuration. They are not Google rankings.' };
  }
  ctx.seoChecks = seoChecks;

  // ---------- Global search ----------
  r.get('/search', (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ results: [] });
    const like = `%${q.slice(0, 100)}%`;
    const results = [];
    for (const it of content.search(q)) results.push({ kind: content.COLLECTIONS[it.collection]?.label || it.collection, title: it.title || `#${it.id}`, status: it.status, href: `#/content/${it.collection}/${it.id}` });
    for (const e of db.prepare("SELECT e.id, e.status, t.title FROM company_events e JOIN event_translations t ON t.event_id = e.id AND t.locale = 'en' WHERE t.title LIKE ? OR e.id IN (SELECT event_id FROM event_translations WHERE title LIKE ? OR description LIKE ?) LIMIT 10").all(like, like, like)) results.push({ kind: 'Company event', title: e.title, status: e.status, href: `#/events/${e.id}` });
    for (const c of db.prepare('SELECT id, name, visible, archived FROM clients WHERE name LIKE ? LIMIT 10').all(like)) results.push({ kind: 'Trusted client', title: c.name, status: c.archived ? 'archived' : c.visible ? 'visible' : 'hidden', href: '#/clients' });
    for (const m of media.list({ q, limit: 10, archived: 'all' }).items) results.push({ kind: `Media (${m.resource_type})`, title: m.title || m.original_filename, status: m.archived ? 'archived' : '', href: `#/media?id=${m.id}` });
    if (can(req, 'submissions:read')) for (const s of privacy.listSubmissions({ q, limit: 10, status: undefined }).items) results.push({ kind: s.type === 'career' ? 'Career application' : 'Quote request', title: `#${s.id} ${s.name}`, status: s.status, href: `#/requests/${s.id}` });
    res.json({ results });
  });

  // ---------- Translation overview ----------
  r.get('/translations', (_req, res) => {
    const out = [];
    for (const name of Object.keys(content.SINGLETONS)) { const c = content.completeness(content.SINGLETONS[name].fields, content.getSingleton(name)); out.push({ area: content.SINGLETONS[name].label, href: `#/content/${name}`, ...c }); }
    for (const coll of Object.keys(content.COLLECTIONS)) for (const it of content.list(coll)) out.push({ area: `${content.COLLECTIONS[coll].label}: ${content.L(it.data[content.COLLECTIONS[coll].titleField], 'en') || `#${it.id}`}`, href: `#/content/${coll}/${it.id}`, status: it.status, ...it.completeness });
    res.json({ items: out, seoFields: SEO_FIELDS.map(f => f.key) });
  });
  return r;
}

module.exports = { contentRoutes };
