'use strict';
const fs = require('node:fs');
const express = require('express');
const multer = require('multer');
const { christmasDefaults } = require('../lib/seasonal');
const { rateLimit } = require('../lib/security');
const { eventsBase } = require('../views/i18n');
const { publicAuthRoutes, accountRoutes } = require('./admin-auth');
const { contentRoutes } = require('./admin-content');
const { opsRoutes } = require('./admin-ops');

/** Snapshot of an event in the shape events.update() accepts, for revisions and rollback. */
function eventSnapshot(e) {
  if (!e) return null;
  const pickT = t => (t ? { title: t.title, slug: t.slug, summary: t.summary, description: t.description, seo_title: t.seo_title, seo_description: t.seo_description } : {});
  return {
    status: e.status, category_id: e.category_id, event_year: e.event_year, event_date: e.event_date, location: e.location,
    featured: e.featured, photo_permission_confirmed: e.photo_permission_confirmed,
    translations: { en: pickT(e.translations.en), fr: pickT(e.translations.fr) },
    media: { images: e.images.map(m => m.id), videos: e.videos.map(m => m.id), documents: e.documents.map(m => m.id), cover_media_id: e.cover_media_id || null },
  };
}

/**
 * Authenticated admin API. Every write needs a session cookie, a same-origin request, a CSRF header
 * and the right permission. Permissions are always checked here on the server, never only in the UI.
 */
function adminApi(ctx) {
  const { auth, audit, seasonal, events, media, settings, clients, content, config } = ctx;
  const r = express.Router();
  const P = auth.requirePermission;
  const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  fs.mkdirSync(config.tmpDir, { recursive: true });
  const upload = multer({
    dest: config.tmpDir,
    limits: { fileSize: Math.max(config.uploads.maxImageMb, config.uploads.maxVideoMb, config.uploads.maxDocumentMb) * 1024 * 1024, files: 20, fields: 20, fieldSize: 10 * 1024 },
  });
  const uploadLimit = rateLimit(auth.limiter, { name: 'upload', limit: 120, windowMs: 15 * 60 * 1000, key: req => `u${req.user?.id}`, message: 'Too many uploads. Please wait a few minutes.' });

  r.use((_req, res, next) => { res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' }); next(); });

  // ---------- Sign-in (no session needed) ----------
  r.use(publicAuthRoutes(ctx));

  r.use(auth.requireAuth);
  r.use(express.json({ limit: '1mb' }));
  r.use(accountRoutes(ctx));
  r.use(P('admin:read'));

  r.get('/system', (_req, res) => res.json({ version: config.version, env: config.env, storage: 'local', limits: config.uploads, timezone: config.timezone, media: media.audit(), chatbot: null }));

  r.use(contentRoutes(ctx));
  r.use(opsRoutes(ctx));

  // ---------- Website Settings > Seasonal Themes ----------
  r.get('/settings/seasonal/christmas', (_req, res) => {
    const g = seasonal.get();
    res.json({ ...g, defaults: christmasDefaults(), status: seasonal.status() });
  });
  r.put('/settings/seasonal/christmas', P('settings:write'), (req, res) => {
    const out = seasonal.save(req.body, req.user.id);
    audit.log('settings.seasonal', { req, details: { enabled: out.enabled } });
    res.json({ settings: out, status: seasonal.status() });
  });
  r.post('/settings/seasonal/christmas/reset', P('settings:write'), (req, res) => {
    const out = seasonal.reset(req.user.id);
    audit.log('settings.seasonal_reset', { req });
    res.json({ settings: out, status: seasonal.status() });
  });

  // ---------- Website Settings > Navigation (V3 API, kept in sync with the CMS menu and homepage sections) ----------
  const eventsNavItem = () => content.bySystemKey('nav', 'events');
  function navigationState() {
    const stored = settings.get('navigation');
    const item = eventsNavItem();
    const sec = content.getHomeSections().find(s => s.key === 'events');
    const home = content.getSingleton('home');
    return {
      eventsLink: item ? { enabled: item.status === 'published', label_en: item.data.label?.en || stored.eventsLink.label_en, label_fr: item.data.label?.fr || stored.eventsLink.label_fr } : stored.eventsLink,
      homepageEventsSection: { enabled: sec ? sec.visible !== false : stored.homepageEventsSection.enabled, limit: Number(home.events_limit) || stored.homepageEventsSection.limit },
    };
  }
  r.get('/settings/navigation', (_req, res) => res.json(navigationState()));
  r.put('/settings/navigation', P('settings:write'), (req, res) => {
    const cur = navigationState();
    const out = settings.setNavigation({ eventsLink: { ...cur.eventsLink, ...(req.body?.eventsLink || {}) }, homepageEventsSection: { ...cur.homepageEventsSection, ...(req.body?.homepageEventsSection || {}) } }, req.user.id);
    const item = eventsNavItem();
    if (item) {
      content.update(item.id, { data: { label: { en: out.eventsLink.label_en, fr: out.eventsLink.label_fr } } }, req.user);
      const want = out.eventsLink.enabled ? 'published' : 'hidden';
      if (item.status !== want) content.setStatus(item.id, want, req.user);
    }
    const sections = content.getHomeSections().map(s => (s.key === 'events' ? { ...s, visible: out.homepageEventsSection.enabled } : s));
    content.saveHomeSections(sections, req.user);
    if (Number(content.getSingleton('home').events_limit) !== out.homepageEventsSection.limit) content.saveSingleton('home', { events_limit: out.homepageEventsSection.limit }, req.user);
    audit.log('settings.navigation', { req, details: out });
    res.json(navigationState());
  });

  // ---------- Event categories ----------
  r.get('/event-categories', (_req, res) => res.json({ items: events.listCategories() }));
  r.post('/event-categories', P('events:write'), (req, res) => { const c = events.saveCategory(req.body); audit.log('events.category_create', { req, entity: 'event_category', id: c.id }); res.status(201).json(c); });
  r.put('/event-categories/:id', P('events:write'), (req, res) => { const c = events.saveCategory(req.body, req.params.id); audit.log('events.category_update', { req, entity: 'event_category', id: req.params.id }); res.json(c); });
  r.delete('/event-categories/:id', P('events:write'), (req, res) => { const c = events.deleteCategory(req.params.id); audit.log('events.category_delete', { req, entity: 'event_category', id: req.params.id }); res.json(c); });

  // ---------- Company events ----------
  const slugRedirects = (before, after) => {
    if (before?.status !== 'published') return;
    for (const lang of ['en', 'fr']) {
      const a = before.translations[lang]?.slug;
      const b = after.translations[lang]?.slug;
      if (a && b && a !== b) content.addRedirect(`${eventsBase(lang)}/${encodeURIComponent(a)}`, `${eventsBase(lang)}/${encodeURIComponent(b)}`);
    }
  };
  const recordEvent = (e, note, req) => content.addRevision('event', e.id, eventSnapshot(e), { status: e.status, note, userId: req.user.id });

  r.get('/events', (req, res) => res.json({ items: events.listAdmin({ status: req.query.status }) }));
  r.get('/events/:id', (req, res) => {
    const e = events.get(req.params.id);
    if (!e) return res.status(404).json({ error: 'Event not found' });
    res.json({ ...e, revisions: content.listRevisions('event', e.id) });
  });
  r.post('/events', P('events:write'), (req, res) => {
    const e = events.create(req.body, req.user.id);
    recordEvent(e, 'Created', req);
    audit.log('events.create', { req, entity: 'event', id: e.id });
    res.status(201).json(e);
  });
  r.put('/events/:id', P('events:write'), (req, res) => {
    const before = events.get(req.params.id);
    if (before && !content.listRevisions('event', before.id).length) recordEvent(before, 'Before first change', req);
    const e = events.update(req.params.id, req.body, req.user.id);
    slugRedirects(before, e);
    recordEvent(e, 'Edited', req);
    audit.log('events.update', { req, entity: 'event', id: e.id });
    res.json(e);
  });
  r.put('/events/:id/media', P('events:write'), (req, res) => {
    const e = events.setMedia(req.params.id, req.body, req.user.id);
    recordEvent(e, 'Media changed', req);
    audit.log('events.media', { req, entity: 'event', id: e.id, details: { images: e.images.length, videos: e.videos.length, documents: e.documents.length } });
    res.json(e);
  });
  r.post('/events/:id/status', P('events:write'), (req, res) => {
    const e = events.setStatus(req.params.id, req.body?.status, req.user.id);
    recordEvent(e, `Status: ${e.status}`, req);
    audit.log(e.status === 'published' ? 'events.publish' : 'events.status', { req, entity: 'event', id: e.id, details: { status: e.status } });
    res.json(e);
  });
  r.post('/events/:id/revisions/:rid/restore', P('events:write'), (req, res) => {
    const rev = content.getRevision(req.params.rid);
    if (!rev || rev.entity !== 'event' || rev.entity_id !== String(Number(req.params.id))) return res.status(404).json({ error: 'Revision not found' });
    const before = events.get(req.params.id);
    const snap = JSON.parse(rev.data_json);
    const e = events.update(req.params.id, snap, req.user.id);
    slugRedirects(before, e);
    recordEvent(e, `Restored revision #${rev.id}`, req);
    audit.log('events.rollback', { req, entity: 'event', id: e.id, details: { revision: rev.id } });
    res.json(e);
  });
  r.delete('/events/:id', P('events:write'), (req, res) => {
    if (req.body?.confirm !== 'DELETE') return res.status(400).json({ error: 'Deleting an event needs explicit confirmation (type DELETE). Consider archiving instead.' });
    const before = events.get(req.params.id);
    if (before) recordEvent(before, 'Before deletion', req);
    const out = events.remove(req.params.id);
    audit.log('events.delete', { req, entity: 'event', id: req.params.id, details: { title: before?.translations?.en?.title } });
    res.json(out);
  });

  // ---------- Media library ----------
  r.get('/media', (req, res) => res.json(media.list({ type: req.query.type, q: req.query.q, folder: req.query.folder, archived: req.query.archived, limit: req.query.limit, offset: req.query.offset })));
  r.get('/media/folders', (_req, res) => res.json({ items: media.folders() }));
  r.get('/media/:id', (req, res) => {
    const m = media.get(req.params.id);
    if (!m) return res.status(404).json({ error: 'Media not found' });
    res.json({ ...media.toAdmin(m), usage: media.usage(m.id) });
  });
  r.get('/media/:id/download', (req, res) => {
    const m = media.get(req.params.id);
    if (!m) return res.status(404).json({ error: 'Media not found' });
    const file = media.filePath(m);
    if (!file || !fs.existsSync(file)) return res.status(404).json({ error: 'The file is missing from storage' });
    res.download(file, m.original_filename || m.filename);
  });

  async function handleUpload(req, res, one) {
    const files = req.files || (req.file ? [req.file] : []);
    if (!files.length) return res.status(400).json({ error: 'No files received' });
    const allowed = req.body.accept ? String(req.body.accept).split(',').filter(k => ['image', 'video', 'document'].includes(k)) : undefined;
    const results = [];
    try {
      for (const f of files) {
        try {
          const buffer = fs.readFileSync(f.path);
          const out = one
            ? await media.replace(req.params.id, buffer, { filename: f.originalname, mimeType: f.mimetype, uploadedBy: req.user.id })
            : await media.createFromBuffer(buffer, {
              filename: f.originalname, mimeType: f.mimetype, folder: req.body.folder || 'media', uploadedBy: req.user.id, allowed,
              allowDuplicate: req.body.allowDuplicate === 'true',
            });
          results.push({ ok: true, filename: f.originalname, ...out });
          audit.log(one ? 'media.replace' : 'media.upload', { req, entity: 'media', id: out.media?.id ?? out.id ?? req.params.id, details: { filename: f.originalname, size: f.size, duplicate: Boolean(out.duplicate) } });
        } catch (e) {
          results.push({ ok: false, filename: f.originalname, error: e.status && e.status < 500 ? e.message : 'The file could not be processed', status: e.status || 500 });
          if (!e.status || e.status >= 500) req.app.locals.log?.(`Upload failed: ${e.stack || e}`);
          else audit.log('media.upload_refused', { req, entity: 'media', details: { filename: f.originalname, reason: e.message } });
        }
      }
    } finally {
      for (const f of files) fs.rm(f.path, { force: true }, () => {});
    }
    const status = results.every(x => !x.ok) ? (results[0].status || 400) : 200;
    res.status(status).json(one ? (results[0].ok ? results[0] : { error: results[0].error }) : { results });
  }
  r.post('/media/upload', P('media:upload'), uploadLimit, upload.array('files', 20), wrap((req, res) => handleUpload(req, res, false)));
  r.post('/media/:id/replace', P('media:upload'), uploadLimit, upload.single('file'), wrap((req, res) => handleUpload(req, res, true)));

  r.put('/media/:id', P('media:upload'), (req, res) => {
    const out = media.update(req.params.id, req.body || {});
    audit.log('media.update', { req, entity: 'media', id: req.params.id, details: { fields: Object.keys(req.body || {}) } });
    res.json(out);
  });
  r.delete('/media/:id', P('media:delete'), (req, res) => {
    const m = media.get(req.params.id);
    const out = media.remove(req.params.id, { confirm: req.body?.confirm, force: req.body?.force === true });
    audit.log('media.delete', { req, entity: 'media', id: req.params.id, details: { filename: m?.original_filename, force: req.body?.force === true } });
    res.json(out);
  });

  // ---------- Trusted Clients ----------
  r.get('/clients', (_req, res) => res.json({ items: clients.listAdmin(), settings: clients.getSettings() }));
  r.post('/clients', P('clients:write'), (req, res) => { const c = clients.create(req.body || {}, req.user.id); audit.log('clients.create', { req, entity: 'client', id: c.id, details: { name: c.name } }); res.status(201).json(c); });
  r.put('/clients/order', P('clients:write'), (req, res) => { const items = clients.reorder(req.body?.ids); audit.log('clients.reorder', { req }); res.json({ items }); });
  r.put('/clients/settings', P('settings:write'), (req, res) => {
    const before = clients.getSettings();
    const out = clients.saveSettings(req.body || {}, req.user.id);
    if (out.position !== before.position) content.moveClientsSection(out.position);
    if (out.enabled !== before.enabled) {
      const sections = content.getHomeSections().map(s => (s.key === 'clients' ? { ...s, visible: out.enabled !== false } : s));
      content.saveHomeSections(sections, req.user);
    }
    audit.log('clients.settings', { req, details: { position: out.position, enabled: out.enabled } });
    res.json(out);
  });
  r.post('/clients/preview', (req, res) => res.json({ html: clients.previewHtml(req.body || {}) }));
  r.get('/clients/:id', (req, res) => res.json(clients.get(req.params.id)));
  r.put('/clients/:id', P('clients:write'), (req, res) => { const c = clients.update(req.params.id, req.body || {}, req.user.id); audit.log('clients.update', { req, entity: 'client', id: c.id }); res.json(c); });
  r.delete('/clients/:id', P('clients:write'), (req, res) => {
    if (req.body?.confirm !== 'DELETE') return res.status(400).json({ error: 'Deleting a client needs explicit confirmation (type DELETE). Consider archiving instead.' });
    const c = clients.get(req.params.id);
    const out = clients.remove(req.params.id);
    audit.log('clients.delete', { req, entity: 'client', id: req.params.id, details: { name: c?.name } });
    res.json(out);
  });

  // ---------- Website Settings > Footer (developer credit) ----------
  r.get('/settings/footer', (_req, res) => res.json(settings.get('developerCredit')));
  r.put('/settings/footer', P('settings:write'), (req, res) => {
    const out = settings.setDeveloperCredit(req.body || {}, req.user.id);
    audit.log('settings.footer_credit', { req, details: { enabled: out.enabled } });
    res.json(out);
  });

  return r;
}

module.exports = { adminApi, eventSnapshot };
