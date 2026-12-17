'use strict';
const express = require('express');
const { publicChristmasPayload } = require('../lib/seasonal');
const { rateLimit } = require('../lib/security');

/** Read-only public API (plus anonymous cookie-consent records). Never returns admin metadata or credentials. */
function publicApi({ seasonal, events, clients, privacy, auth }) {
  const r = express.Router();
  r.use((req, res, next) => { if (req.method === 'GET') res.set('Cache-Control', 'public, max-age=60'); next(); });

  r.get('/seasonal', (_req, res) => {
    res.json({ christmas: publicChristmasPayload(seasonal.get().settings), timezone: 'America/Toronto' });
  });

  r.get('/events', (req, res) => {
    const lang = req.query.lang === 'fr' ? 'fr' : 'en';
    res.json({ items: events.listPublished(lang, { featured: req.query.featured === '1', category: typeof req.query.category === 'string' ? req.query.category : undefined, limit: req.query.limit }) });
  });

  r.get('/events/:slug', (req, res) => {
    const lang = req.query.lang === 'fr' ? 'fr' : 'en';
    const e = events.findBySlug(lang, req.params.slug);
    if (!e) return res.status(404).json({ error: 'Event not found' });
    res.json(e);
  });

  r.get('/clients', (req, res) => {
    const s = clients.getSettings();
    if (!s.enabled) return res.json({ enabled: false, items: [] });
    const lang = req.query.lang === 'fr' ? 'fr' : 'en';
    const fr = lang === 'fr';
    res.json({ enabled: true, eyebrow: fr ? s.eyebrow_fr : s.eyebrow_en, heading: fr ? s.heading_fr : s.heading_en, description: fr ? s.description_fr : s.description_en, points: fr ? s.points_fr : s.points_en, items: clients.listPublic(lang) });
  });

  r.get('/event-categories', (_req, res) => res.json({ items: events.listCategories().map(({ id, slug, name_en, name_fr }) => ({ id, slug, name_en, name_fr })) }));

  // Anonymous consent record: random ID, policy version, choices and time. No IP address or other personal information is stored.
  r.post('/consent', rateLimit(auth.limiter, { name: 'consent', limit: 30, windowMs: 3600e3 }), express.json({ limit: '2kb' }), (req, res) => {
    if (!auth.sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin request refused' });
    res.set('Cache-Control', 'no-store').json(privacy.recordConsent(req.body || {}));
  });
  return r;
}

module.exports = { publicApi };
