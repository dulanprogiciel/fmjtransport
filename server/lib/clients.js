'use strict';
const { tx } = require('../db');

class ClientError extends Error {
  constructor(message, status = 400, errors) { super(message); this.status = status; if (errors) this.errors = errors; }
}

const POSITIONS = ['after-services', 'after-about', 'after-video', 'after-fleet', 'after-events', 'before-quote'];

const SETTINGS_DEFAULTS = {
  enabled: true,
  heading_en: 'TRUSTED BY INDUSTRY LEADERS',
  heading_fr: "LA CONFIANCE DES LEADERS DE L'INDUSTRIE",
  description_en: 'Proud to support established companies across the construction, infrastructure and transportation industries. Built on reliability, professionalism and lasting business relationships.',
  description_fr: "Fiers d'accompagner des entreprises reconnues dans les secteurs de la construction, des infrastructures et du transport. Des relations d'affaires durables, fondées sur la fiabilité et le professionnalisme.",
  layout: 'marquee',          // 'marquee' | 'grid'
  animate: true,
  speed: 1,                   // 0.25 (slow) to 3 (fast)
  direction: 'left',          // 'left' | 'right'
  logoStyle: 'monochrome',    // 'monochrome' (colour on hover) | 'original'
  position: 'after-about',    // between the company introduction and the fleet showcase
};

const INITIAL_CLIENTS = ['Roxboro', 'Loiselle', 'Demix', 'Excavation Darche', 'M.Potvin', 'Uniroc', 'Pavage SF'];

const bool = v => v === true || v === 1 || v === '1' || v === 'true';
const seedKey = name => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function createClientService(db, media, settings) {
  // ---------- Section settings ----------
  function getSettings() { return { ...SETTINGS_DEFAULTS, ...(settings.get('trustedClients') || {}) }; }

  function validateSettings(input, base = getSettings()) {
    const i = { ...base, ...input };
    const errors = [];
    const text = (k, max) => {
      const v = String(i[k] ?? '').trim();
      if (!v) errors.push(`${k} is required`);
      if (v.length > max) errors.push(`${k} must be at most ${max} characters`);
      return v;
    };
    const out = {
      enabled: bool(i.enabled),
      heading_en: text('heading_en', 90), heading_fr: text('heading_fr', 90),
      description_en: text('description_en', 400), description_fr: text('description_fr', 400),
      layout: i.layout, animate: bool(i.animate), speed: Number(i.speed), direction: i.direction, logoStyle: i.logoStyle, position: i.position,
    };
    if (!['marquee', 'grid'].includes(out.layout)) errors.push('layout must be marquee or grid');
    if (!['left', 'right'].includes(out.direction)) errors.push('direction must be left or right');
    if (!['monochrome', 'original'].includes(out.logoStyle)) errors.push('logoStyle must be monochrome or original');
    if (!POSITIONS.includes(out.position)) errors.push(`position must be one of: ${POSITIONS.join(', ')}`);
    if (!Number.isFinite(out.speed) || out.speed < 0.25 || out.speed > 3) errors.push('speed must be between 0.25 and 3');
    else out.speed = Math.round(out.speed * 100) / 100;
    if (errors.length) throw new ClientError('Validation failed', 400, errors);
    return out;
  }

  function saveSettings(input, userId) {
    const out = validateSettings(input);
    settings.set('trustedClients', out, userId);
    return out;
  }

  // ---------- Clients ----------
  function row(id) { return db.prepare('SELECT * FROM clients WHERE id = ?').get(Number(id)); }

  function toAdmin(c) {
    if (!c) return null;
    return { ...c, visible: Boolean(c.visible), archived: Boolean(c.archived), link_enabled: Boolean(c.link_enabled), logo: c.logo_media_id ? media.toAdmin(media.get(c.logo_media_id)) : null };
  }

  function get(id) {
    const c = row(id);
    if (!c) throw new ClientError('Client not found', 404);
    return toAdmin(c);
  }

  const listAdmin = () => db.prepare('SELECT * FROM clients ORDER BY archived, sort_order, id').all().map(toAdmin);

  function validate(data, existing = {}) {
    const errors = [];
    const pick = (k, d) => (data[k] !== undefined ? data[k] : existing[k] !== undefined ? existing[k] : d);
    const name = String(pick('name', '')).trim();
    if (!name) errors.push('Client name is required');
    if (name.length > 80) errors.push('Client name must be at most 80 characters');
    let website_url = pick('website_url', null);
    website_url = website_url ? String(website_url).trim() : null;
    if (website_url) {
      try {
        const u = new URL(website_url);
        if (!['http:', 'https:'].includes(u.protocol)) throw new Error();
        website_url = u.href;
      } catch { errors.push('Website must be a full address starting with https://'); }
    }
    const link_enabled = bool(pick('link_enabled', false)) ? 1 : 0;
    if (link_enabled && !website_url) errors.push('Add a website address before enabling the link');
    const logo_media_id = pick('logo_media_id', null) ? Number(pick('logo_media_id')) : null;
    if (logo_media_id) {
      const m = media.get(logo_media_id);
      if (!m || m.resource_type !== 'image') errors.push('Logo must be an image from the media library');
    }
    const logo_scale = Number(pick('logo_scale', 1));
    if (!Number.isFinite(logo_scale) || logo_scale < 0.5 || logo_scale > 1.6) errors.push('Logo size must be between 0.5 and 1.6');
    const alt_en = String(pick('alt_en', '')).trim().slice(0, 200);
    const alt_fr = String(pick('alt_fr', '')).trim().slice(0, 200);
    if (errors.length) throw new ClientError('Validation failed', 400, errors);
    return {
      name, website_url, link_enabled, logo_media_id, logo_scale: Math.round(logo_scale * 100) / 100, alt_en, alt_fr,
      visible: bool(pick('visible', true)) ? 1 : 0, archived: bool(pick('archived', false)) ? 1 : 0,
    };
  }

  function create(data, userId) {
    const v = validate(data);
    const next = db.prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 n FROM clients').get().n;
    const id = db.prepare(`INSERT INTO clients (name, website_url, link_enabled, logo_media_id, logo_scale, alt_en, alt_fr, visible, archived, sort_order, created_by, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(v.name, v.website_url, v.link_enabled, v.logo_media_id, v.logo_scale, v.alt_en, v.alt_fr, v.visible, v.archived, next, userId ?? null, userId ?? null).lastInsertRowid;
    return get(id);
  }

  function update(id, data, userId) {
    const c = row(id);
    if (!c) throw new ClientError('Client not found', 404);
    const v = validate(data, c);
    db.prepare(`UPDATE clients SET name = ?, website_url = ?, link_enabled = ?, logo_media_id = ?, logo_scale = ?, alt_en = ?, alt_fr = ?, visible = ?, archived = ?,
      updated_at = datetime('now'), updated_by = ? WHERE id = ?`).run(v.name, v.website_url, v.link_enabled, v.logo_media_id, v.logo_scale, v.alt_en, v.alt_fr, v.visible, v.archived, userId ?? null, c.id);
    return get(c.id);
  }

  /** Permanently removes the client. Its logo stays in the media library. */
  function remove(id) {
    const r = db.prepare('DELETE FROM clients WHERE id = ?').run(Number(id));
    if (!r.changes) throw new ClientError('Client not found', 404);
    return { deleted: true, logoKept: true };
  }

  function reorder(ids) {
    if (!Array.isArray(ids) || !ids.length) throw new ClientError('ids must be a non-empty list');
    const clean = ids.map(Number);
    const all = db.prepare('SELECT id FROM clients').all().map(r => r.id);
    if (clean.some(id => !all.includes(id)) || new Set(clean).size !== clean.length) throw new ClientError('ids contain unknown or repeated clients');
    tx(db, () => clean.forEach((id, i) => db.prepare('UPDATE clients SET sort_order = ? WHERE id = ?').run(i, id)));
    return listAdmin();
  }

  /** Seeds the seven supplied clients once. Never duplicates, and never restores clients an admin deleted. */
  function seedInitial() {
    if (settings.get('seed:trusted-clients-v1')) return 0;
    let added = 0;
    tx(db, () => {
      INITIAL_CLIENTS.forEach((name, i) => {
        const r = db.prepare('INSERT OR IGNORE INTO clients (name, seed_key, sort_order) VALUES (?, ?, ?)').run(name, seedKey(name), i);
        added += r.changes;
      });
      settings.set('seed:trusted-clients-v1', { seededAt: new Date().toISOString() });
    });
    return added;
  }

  // ---------- Public ----------
  function listPublic(lang = 'en') {
    return db.prepare('SELECT * FROM clients WHERE visible = 1 AND archived = 0 ORDER BY sort_order, id').all().map(c => {
      const m = c.logo_media_id ? media.get(c.logo_media_id) : null;
      return {
        id: c.id, name: c.name, url: c.link_enabled && c.website_url ? c.website_url : null, scale: c.logo_scale,
        logo: m ? { src: media.urlFor(m), width: m.width, height: m.height, alt: (lang === 'fr' ? c.alt_fr || c.alt_en : c.alt_en || c.alt_fr) || c.name } : null,
      };
    });
  }

  /** Section HTML for the admin preview (unsaved settings + current clients). */
  function previewHtml({ settings: s, lang = 'en' }) {
    const { clientsSection } = require('../views/clients');
    const merged = validateSettings({ ...(s || {}), enabled: true });
    return clientsSection(lang === 'fr' ? 'fr' : 'en', merged, listPublic(lang)) || '<p style="padding:2rem;font-family:sans-serif">No visible clients.</p>';
  }

  return { getSettings, saveSettings, validateSettings, listAdmin, get, create, update, remove, reorder, seedInitial, listPublic, previewHtml, POSITIONS };
}

module.exports = { createClientService, ClientError, SETTINGS_DEFAULTS, INITIAL_CLIENTS, POSITIONS };
