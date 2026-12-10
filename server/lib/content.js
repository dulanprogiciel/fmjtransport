'use strict';
/** CMS service: collections (services, fleet, jobs, pages, legal…), singletons (homepage, company, footer…), revisions and trash. */
const { COLLECTIONS, SINGLETONS, BLOCKS, DEFAULTS, HOME_SECTIONS } = require('./schemas');
const { slugify } = require('./files');
const { tx } = require('../db');

class ContentError extends Error {
  constructor(message, status = 400, errors) { super(message); this.status = status; if (errors) this.errors = errors; }
}

const LANGS = ['en', 'fr'];
const RESERVED_SLUGS = new Set(['events', 'evenements', 'services', 'fleet', 'flotte', 'careers', 'carrieres', 'admin', 'api', 'media', 'assets', 'fonts', 'css', 'js',
  'forms', 'sitemap.xml', 'robots.txt', 'favicon.png', 'favicon.ico', 'theme.css', 'healthz', 'index.html', 'en', 'fr', 'search', 'login']);
const STATIC_PATH = /^\/(assets\/[A-Za-z0-9_\-/]+\.[a-z0-9]{2,5}|favicon\.png)$/;

/** Accepts '', #anchor, /relative/path, https://…, http://…, mailto:…, tel:… — never javascript: or protocol-relative URLs. */
function cleanLink(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^#[A-Za-z0-9_-]{1,60}$/.test(s)) return s;
  if (/^\/(?![/\\])[^\s<>"'`]*$/.test(s)) return s;
  if (/^mailto:[^\s<>"'`]+$/i.test(s)) return s;
  if (/^tel:\+?[0-9 ()-]{3,25}$/i.test(s)) return s;
  try {
    const u = new URL(s);
    if (['https:', 'http:'].includes(u.protocol) && !/[<>"'`\s]/.test(s)) return s;
  } catch { /* fall through */ }
  return null;
}

function createContentService(db, { media, settings, audit } = {}) {
  // ---------- Validation ----------
  function checkMedia(id, kind, label, errors) {
    if (id === null || id === undefined || id === '') return null;
    if (typeof id === 'string' && STATIC_PATH.test(id) && !id.includes('..')) return id;
    const n = Number(id);
    const m = Number.isInteger(n) ? media.get(n) : null;
    if (!m) { errors.push(`${label}: file not found in the media library`); return null; }
    if (kind && m.resource_type !== kind) { errors.push(`${label}: must be ${kind === 'image' ? 'an image' : kind === 'video' ? 'a video' : 'a document'}`); return null; }
    return n;
  }

  function validateScalar(f, v, label, errors) {
    switch (f.type) {
      case 'text': case 'textarea': case 'markdown': {
        const s = String(v ?? '').replace(/\r\n/g, '\n');
        const max = f.max || (f.type === 'text' ? 300 : f.type === 'textarea' ? 2000 : 50000);
        const out = f.type === 'text' ? s.replace(/\s+/g, ' ').trim() : s.trim();
        if (out.length > max) errors.push(`${label}: at most ${max} characters`);
        return out.slice(0, max);
      }
      case 'email': {
        const s = String(v ?? '').trim();
        if (s && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(s)) errors.push(`${label}: not a valid email address`);
        return s.slice(0, f.max || 200);
      }
      case 'tel': {
        const s = String(v ?? '').trim();
        if (s && !/^\+?[0-9]{7,15}$/.test(s)) errors.push(`${label}: use international digits only, e.g. +14388897399`);
        return s;
      }
      case 'number': {
        if (v === '' || v == null) return f.default ?? null;
        const n = Number(v);
        if (!Number.isFinite(n) || (f.min != null && n < f.min) || (f.max != null && n > f.max)) { errors.push(`${label}: must be a number${f.min != null ? ` from ${f.min} to ${f.max}` : ''}`); return null; }
        return n;
      }
      case 'bool': return v === true || v === 1 || v === 'true' || v === '1';
      case 'select': {
        const s = String(v ?? f.default ?? '');
        if (f.optionsFrom) {
          if (!s) return '';
          const ok = db.prepare('SELECT 1 FROM content_items WHERE collection = ? AND id = ? AND deleted_at IS NULL').get(f.optionsFrom, Number(s));
          if (!ok) errors.push(`${label}: unknown option`);
          return ok ? s : '';
        }
        if (s && !f.options.includes(s)) { errors.push(`${label}: must be one of ${f.options.join(', ')}`); return f.default || f.options[0]; }
        return s || f.default || '';
      }
      case 'link': {
        const s = cleanLink(v);
        if (s === null) { errors.push(`${label}: links must start with https://, /, #, mailto: or tel:`); return ''; }
        return s;
      }
      case 'color': {
        const s = String(v ?? '').trim();
        if (!/^#[0-9a-f]{6}$/i.test(s)) { errors.push(`${label}: use a colour like #e10600`); return f.default || '#000000'; }
        return s.toLowerCase();
      }
      case 'date': {
        const s = String(v ?? '').trim();
        if (s && !(/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)))) { errors.push(`${label}: use the format YYYY-MM-DD`); return ''; }
        return s;
      }
      case 'image': return checkMedia(v, 'image', label, errors);
      case 'video': return checkMedia(v, 'video', label, errors);
      case 'images': case 'documents': {
        const arr = Array.isArray(v) ? v.slice(0, 60) : [];
        const kind = f.type === 'images' ? 'image' : 'document';
        return [...new Set(arr.map(x => checkMedia(x, kind, label, errors)).filter(x => x != null))];
      }
      case 'list': {
        const arr = Array.isArray(v) ? v : String(v ?? '').split('\n');
        const items = arr.map(x => String(x ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
        if (items.length > (f.maxItems || 30)) errors.push(`${label}: at most ${f.maxItems || 30} items`);
        for (const it of items) if (it.length > (f.max || 200)) errors.push(`${label}: each item at most ${f.max || 200} characters`);
        return items.slice(0, f.maxItems || 30);
      }
      case 'repeater': {
        const arr = Array.isArray(v) ? v.slice(0, 50) : [];
        return arr.map((row, i) => validateFields(f.fields, row || {}, `${label} #${i + 1}`, errors));
      }
      case 'blocks': {
        const arr = Array.isArray(v) ? v.slice(0, 120) : [];
        return arr.map((b, i) => {
          const def = BLOCKS[b?.type];
          if (!def) { errors.push(`${label} #${i + 1}: unknown block type`); return null; }
          return { type: b.type, ...validateFields(def.fields, b, `${def.label} block #${i + 1}`, errors) };
        }).filter(Boolean);
      }
      default: return null;
    }
  }

  function isEmpty(f, v) {
    if (v == null || v === '') return true;
    if (Array.isArray(v)) return v.length === 0;
    return false;
  }

  function validateField(f, v, prefix, errors) {
    const label = `${prefix ? `${prefix} › ` : ''}${f.label || f.key}`;
    if (f.i18n) {
      const src = v && typeof v === 'object' && !Array.isArray(v) ? v : { en: v, fr: v };
      const out = {};
      for (const l of LANGS) out[l] = validateScalar(f, src[l], `${label} (${l.toUpperCase()})`, errors);
      if (f.required && LANGS.every(l => isEmpty(f, out[l]))) errors.push(`${label} is required`);
      return out;
    }
    const out = validateScalar(f, v, label, errors);
    if (f.required && isEmpty(f, out)) errors.push(`${label} is required`);
    return out;
  }

  function validateFields(fields, input, prefix, errors) {
    const out = {};
    for (const f of fields) out[f.key] = validateField(f, input?.[f.key], prefix, errors);
    return out;
  }

  /** Media IDs referenced anywhere in validated data (for usage tracking). */
  function mediaIds(fields, data, acc = new Set()) {
    for (const f of fields) {
      const vals = f.i18n ? LANGS.map(l => data?.[f.key]?.[l]) : [data?.[f.key]];
      for (const v of vals) {
        if (['image', 'video'].includes(f.type) && Number.isInteger(v)) acc.add(v);
        if (['images', 'documents'].includes(f.type) && Array.isArray(v)) v.filter(Number.isInteger).forEach(x => acc.add(x));
        if (f.type === 'repeater' && Array.isArray(v)) v.forEach(row => mediaIds(f.fields, row, acc));
        if (f.type === 'blocks' && Array.isArray(v)) v.forEach(b => BLOCKS[b.type] && mediaIds(BLOCKS[b.type].fields, b, acc));
      }
    }
    return acc;
  }
  function setRefs(owner, ids) {
    db.prepare('DELETE FROM media_refs WHERE owner = ?').run(owner);
    const ins = db.prepare('INSERT OR IGNORE INTO media_refs (owner, media_id) VALUES (?, ?)');
    for (const id of ids) ins.run(owner, id);
  }

  /** Share of bilingual fields that have both French and English text. */
  function completeness(fields, data) {
    let total = 0, complete = 0;
    const missing = [];
    const walk = (fs, d, prefix) => {
      for (const f of fs) {
        if (f.group === 'SEO' && f.key !== 'seo_title' && f.key !== 'seo_description') continue;
        const v = d?.[f.key];
        if (f.i18n && ['text', 'textarea', 'markdown', 'list'].includes(f.type)) {
          const has = l => (Array.isArray(v?.[l]) ? v[l].length > 0 : Boolean(String(v?.[l] ?? '').trim()));
          if (has('en') || has('fr')) {
            total += 1;
            if (has('en') && has('fr')) complete += 1; else missing.push(`${prefix}${f.label || f.key} (${has('en') ? 'FR' : 'EN'})`);
          }
        }
        if (f.type === 'repeater' && Array.isArray(v)) v.forEach((row, i) => walk(f.fields, row, `${prefix}${f.label} #${i + 1} › `));
        if (f.type === 'blocks' && Array.isArray(v)) v.forEach((b, i) => BLOCKS[b.type] && walk(BLOCKS[b.type].fields, b, `${prefix}Block #${i + 1} › `));
      }
    };
    walk(fields, data, '');
    return { total, complete, percent: total ? Math.round((complete / total) * 100) : 100, missing };
  }

  // ---------- Revisions ----------
  function addRevision(entity, id, data, { status = null, note = '', userId = null } = {}) {
    db.prepare('INSERT INTO revisions (entity, entity_id, data_json, status, note, user_id) VALUES (?, ?, ?, ?, ?, ?)').run(entity, String(id), JSON.stringify(data), status, note, userId);
    // Keep the last 50 revisions per item.
    db.prepare(`DELETE FROM revisions WHERE entity = ? AND entity_id = ? AND id NOT IN (SELECT id FROM revisions WHERE entity = ? AND entity_id = ? ORDER BY id DESC LIMIT 50)`).run(entity, String(id), entity, String(id));
  }
  const listRevisions = (entity, id) => db.prepare(`SELECT r.id, r.status, r.note, r.created_at, u.email user_email FROM revisions r LEFT JOIN users u ON u.id = r.user_id
    WHERE r.entity = ? AND r.entity_id = ? ORDER BY r.id DESC LIMIT 50`).all(entity, String(id));
  const getRevision = rid => db.prepare('SELECT * FROM revisions WHERE id = ?').get(Number(rid));

  // ---------- Singletons ----------
  function getSingleton(name) {
    if (!SINGLETONS[name]) throw new ContentError('Unknown settings group', 404);
    const stored = settings.get(`content:${name}`) || {};
    const def = structuredClone(DEFAULTS[name] || {});
    const out = { ...def };
    for (const f of SINGLETONS[name].fields) if (stored[f.key] !== undefined) out[f.key] = f.i18n && def[f.key] && typeof stored[f.key] === 'object' && !Array.isArray(stored[f.key]) ? { ...def[f.key], ...stored[f.key] } : stored[f.key];
    return out;
  }

  function saveSingleton(name, input, user, { note = '' } = {}) {
    const def = SINGLETONS[name];
    if (!def) throw new ContentError('Unknown settings group', 404);
    const current = getSingleton(name);
    const merged = { ...current };
    for (const f of def.fields) if (input[f.key] !== undefined) merged[f.key] = input[f.key];
    const errors = [];
    const data = validateFields(def.fields, merged, '', errors);
    if (name === 'theme') themeChecks(data, errors);
    if (errors.length) throw new ContentError('Validation failed', 400, errors);
    tx(db, () => {
      if (!db.prepare('SELECT 1 FROM revisions WHERE entity = ? AND entity_id = ?').get('settings', name)) addRevision('settings', name, current, { note: 'Before first change (approved V3 content)' });
      settings.set(`content:${name}`, data, user?.id);
      addRevision('settings', name, data, { note, userId: user?.id });
      setRefs(`settings:${name}`, mediaIds(def.fields, data));
    });
    audit?.log('settings.update', { user, entity: 'settings', id: name, details: { fields: Object.keys(input).filter(k => def.fields.some(f => f.key === k)).slice(0, 40) } });
    return getSingleton(name);
  }

  function themeChecks(t, errors) {
    const lum = hex => {
      const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    if (t.red && ratio(t.red, '#ffffff') < 4.5) errors.push(`Brand red: white text on ${t.red} has a contrast of ${ratio(t.red, '#ffffff').toFixed(2)}:1; at least 4.5:1 is required for accessibility`);
    if (t.red_dark && ratio(t.red_dark, '#ffffff') < 4.5) errors.push('Brand red (hover): contrast with white text must be at least 4.5:1');
    if (t.black && ratio(t.black, '#ffffff') < 7) errors.push('Dark background: must stay dark enough for white text (contrast 7:1)');
    if (t.light_bg && ratio(t.light_bg, '#141416') < 7) errors.push('Light section background: must stay light enough for dark text (contrast 7:1)');
  }

  // ---------- Homepage section order ----------
  const POS_TO_PREV = { 'after-services': 'services', 'after-about': 'about', 'after-video': 'video', 'after-fleet': 'fleet', 'after-events': 'events' };
  function defaultHomeSections() {
    const pos = settings.get('trustedClients')?.position || 'after-about';
    const order = HOME_SECTIONS.filter(k => k !== 'clients');
    if (pos === 'before-quote') order.splice(order.indexOf('quote'), 0, 'clients');
    else order.splice(order.indexOf(POS_TO_PREV[pos] || 'about') + 1, 0, 'clients');
    return order.map(key => ({ key, visible: true }));
  }
  function getHomeSections() {
    const stored = settings.get('homeSections');
    if (!Array.isArray(stored)) return defaultHomeSections();
    const known = stored.filter(s => HOME_SECTIONS.includes(s.key));
    for (const k of HOME_SECTIONS) if (!known.some(s => s.key === k)) known.push({ key: k, visible: true });
    return known;
  }
  function saveHomeSections(list, user) {
    if (!Array.isArray(list)) throw new ContentError('Send the list of sections');
    const seen = new Set();
    const out = [];
    for (const s of list) {
      if (!HOME_SECTIONS.includes(s?.key) || seen.has(s.key)) continue;
      seen.add(s.key);
      out.push({ key: s.key, visible: s.key === 'hero' ? true : s.visible !== false });
    }
    for (const k of HOME_SECTIONS) if (!seen.has(k)) out.push({ key: k, visible: true });
    if (out[0].key !== 'hero') { const i = out.findIndex(s => s.key === 'hero'); out.unshift(out.splice(i, 1)[0]); }
    settings.set('homeSections', out, user?.id);
    // Keep the Trusted Clients "position" setting in step with the order.
    const i = out.findIndex(s => s.key === 'clients');
    const prev = out[i - 1]?.key, next = out[i + 1]?.key;
    const pos = Object.entries(POS_TO_PREV).find(([, v]) => v === prev)?.[0] || (next === 'quote' ? 'before-quote' : null);
    const tc = settings.get('trustedClients');
    if (pos && tc && tc.position !== pos) settings.set('trustedClients', { ...tc, position: pos }, user?.id);
    audit?.log('settings.update', { user, entity: 'settings', id: 'homeSections', details: { order: out.map(s => `${s.key}${s.visible ? '' : ' (hidden)'}`) } });
    return out;
  }
  /** Called when the Trusted Clients position changes from its own settings form. */
  function moveClientsSection(position) {
    const stored = settings.get('homeSections');
    if (!Array.isArray(stored)) return;
    const vis = stored.find(s => s.key === 'clients')?.visible !== false;
    const order = stored.filter(s => s.key !== 'clients');
    const idx = position === 'before-quote' ? order.findIndex(s => s.key === 'quote') : order.findIndex(s => s.key === (POS_TO_PREV[position] || 'about')) + 1;
    order.splice(Math.max(1, idx), 0, { key: 'clients', visible: vis });
    settings.set('homeSections', order);
  }

  // ---------- Collections ----------
  const def = c => { const d = COLLECTIONS[c]; if (!d) throw new ContentError('Unknown collection', 404); return d; };
  const rowOf = id => db.prepare('SELECT * FROM content_items WHERE id = ?').get(Number(id));
  function hydrate(r) {
    if (!r) return null;
    const d = COLLECTIONS[r.collection];
    const data = JSON.parse(r.data_json || '{}');
    return { id: r.id, collection: r.collection, system_key: r.system_key, status: r.status, sort_order: r.sort_order, parent_id: r.parent_id, slug_en: r.slug_en, slug_fr: r.slug_fr,
      published_at: r.published_at, deleted_at: r.deleted_at, created_at: r.created_at, updated_at: r.updated_at, data, completeness: d ? completeness(d.fields, data) : null };
  }

  function list(collection, { status, deleted = false, q } = {}) {
    def(collection);
    const where = ['collection = ?', deleted ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL'];
    const args = [collection];
    if (status) { where.push('status = ?'); args.push(String(status)); }
    if (q) { where.push('data_json LIKE ?'); args.push(`%${String(q).slice(0, 100)}%`); }
    return db.prepare(`SELECT * FROM content_items WHERE ${where.join(' AND ')} ORDER BY sort_order, id`).all(...args).map(hydrate);
  }

  function get(id) {
    const r = rowOf(id);
    if (!r) throw new ContentError('Not found', 404);
    return hydrate(r);
  }

  function pathFor(collection, lang, slug) {
    const d = COLLECTIONS[collection];
    return d?.routes && slug ? `${d.routes[lang]}${encodeURIComponent(slug)}` : null;
  }

  function slugFor(collection, lang, wanted, title, id) {
    let base = slugify(wanted || title || 'page');
    if (['pages', 'legal'].includes(collection) && RESERVED_SLUGS.has(base)) base = `${base}-page`;
    let slug = base;
    const taken = s => db.prepare(`SELECT 1 FROM content_items WHERE collection IN (${['pages', 'legal'].includes(collection) ? "'pages','legal'" : '?'}) AND slug_${lang} = ? AND id != ? AND deleted_at IS NULL`)
      .get(...(['pages', 'legal'].includes(collection) ? [] : [collection]), s, Number(id) || 0);
    for (let n = 2; taken(slug); n++) slug = `${base}-${n}`;
    return slug;
  }

  function addRedirect(from, to) {
    if (!from || !to || from === to) return;
    db.prepare('DELETE FROM redirects WHERE from_path = ?').run(to); // never redirect away from a live page
    db.prepare('INSERT INTO redirects (from_path, to_path, code, auto) VALUES (?, ?, 301, 1) ON CONFLICT(from_path) DO UPDATE SET to_path = excluded.to_path').run(from, to);
    db.prepare('UPDATE redirects SET to_path = ? WHERE to_path = ?').run(to, from); // collapse chains
  }

  function create(collection, input, user, { status, systemKey = null, sortOrder } = {}) {
    const d = def(collection);
    const errors = [];
    const data = validateFields(d.fields, input.data || input, '', errors);
    if (errors.length) throw new ContentError('Validation failed', 400, errors);
    const st = status || input.status || d.statuses[0];
    if (!d.statuses.includes(st)) throw new ContentError(`Status must be one of ${d.statuses.join(', ')}`);
    const title = data[d.titleField];
    const slugs = d.slugs ? { en: slugFor(collection, 'en', input.slug_en, title?.en || title?.fr), fr: slugFor(collection, 'fr', input.slug_fr, title?.fr || title?.en) } : { en: null, fr: null };
    const order = sortOrder ?? (db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 n FROM content_items WHERE collection = ?').get(collection).n);
    const parent = d.nested && input.parent_id ? Number(input.parent_id) : null;
    const id = tx(db, () => {
      const newId = Number(db.prepare(`INSERT INTO content_items (collection, system_key, status, sort_order, parent_id, slug_en, slug_fr, data_json, published_at, created_by, updated_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(collection, systemKey, st, order, parent, slugs.en, slugs.fr, JSON.stringify(data), st === 'published' ? new Date().toISOString() : null, user?.id ?? null, user?.id ?? null).lastInsertRowid);
      setRefs(`content:${newId}`, mediaIds(d.fields, data));
      addRevision('content', newId, data, { status: st, note: 'Created', userId: user?.id });
      return newId;
    });
    audit?.log('content.create', { user, entity: collection, id, details: { status: st, title: title?.en || title?.fr || '' } });
    return get(id);
  }

  function update(id, input, user) {
    const r = rowOf(id);
    if (!r || r.deleted_at) throw new ContentError('Not found', 404);
    const d = def(r.collection);
    const current = JSON.parse(r.data_json);
    const merged = { ...current, ...(input.data || {}) };
    const errors = [];
    const data = validateFields(d.fields, merged, '', errors);
    if (errors.length) throw new ContentError('Validation failed', 400, errors);
    let { slug_en, slug_fr } = r;
    if (d.slugs) {
      const title = data[d.titleField];
      if (input.slug_en !== undefined) slug_en = slugFor(r.collection, 'en', input.slug_en || title?.en, title?.en, r.id);
      if (input.slug_fr !== undefined) slug_fr = slugFor(r.collection, 'fr', input.slug_fr || title?.fr, title?.fr, r.id);
    }
    const parent = d.nested && input.parent_id !== undefined ? (input.parent_id ? Number(input.parent_id) : null) : r.parent_id;
    if (parent === r.id) throw new ContentError('An item cannot be its own parent');
    tx(db, () => {
      db.prepare("UPDATE content_items SET data_json = ?, slug_en = ?, slug_fr = ?, parent_id = ?, updated_at = datetime('now'), updated_by = ? WHERE id = ?")
        .run(JSON.stringify(data), slug_en, slug_fr, parent, user?.id ?? null, r.id);
      setRefs(`content:${r.id}`, mediaIds(d.fields, data));
      addRevision('content', r.id, data, { status: r.status, note: input.note || 'Edited', userId: user?.id });
      if (r.status === 'published') {
        for (const l of LANGS) {
          const before = r[`slug_${l}`], after = l === 'en' ? slug_en : slug_fr;
          if (before && after && before !== after) addRedirect(pathFor(r.collection, l, before), pathFor(r.collection, l, after));
        }
      }
    });
    audit?.log('content.update', { user, entity: r.collection, id: r.id, details: { slugChanged: slug_en !== r.slug_en || slug_fr !== r.slug_fr } });
    return get(r.id);
  }

  function setStatus(id, status, user) {
    const r = rowOf(id);
    if (!r || r.deleted_at) throw new ContentError('Not found', 404);
    const d = def(r.collection);
    if (!d.statuses.includes(status)) throw new ContentError(`Status must be one of ${d.statuses.join(', ')}`);
    db.prepare("UPDATE content_items SET status = ?, published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END, updated_at = datetime('now'), updated_by = ? WHERE id = ?")
      .run(status, status, new Date().toISOString(), user?.id ?? null, r.id);
    addRevision('content', r.id, JSON.parse(r.data_json), { status, note: `Status: ${status}`, userId: user?.id });
    audit?.log(status === 'published' ? 'content.publish' : r.status === 'published' ? 'content.unpublish' : 'content.status', { user, entity: r.collection, id: r.id, details: { from: r.status, to: status } });
    return get(r.id);
  }

  function reorder(collection, items, user) {
    const d = def(collection);
    if (!Array.isArray(items)) throw new ContentError('Send the ordered list of IDs');
    tx(db, () => items.forEach((it, i) => {
      const id = Number(typeof it === 'object' ? it.id : it);
      const parent = d.nested && typeof it === 'object' ? (it.parent_id ? Number(it.parent_id) : null) : undefined;
      if (parent !== undefined) db.prepare('UPDATE content_items SET sort_order = ?, parent_id = ? WHERE id = ? AND collection = ? AND id != ?').run(i + 1, parent, id, collection, parent ?? -1);
      else db.prepare('UPDATE content_items SET sort_order = ? WHERE id = ? AND collection = ?').run(i + 1, id, collection);
    }));
    audit?.log('content.reorder', { user, entity: collection, details: { count: items.length } });
    return list(collection);
  }

  function softDelete(id, user) {
    const r = rowOf(id);
    if (!r || r.deleted_at) throw new ContentError('Not found', 404);
    if (r.system_key && COLLECTIONS[r.collection]?.system) throw new ContentError('This is a required system page and cannot be deleted. You can edit it instead.', 409);
    db.prepare("UPDATE content_items SET deleted_at = datetime('now'), status = CASE WHEN status = 'published' THEN 'hidden' ELSE status END WHERE id = ?").run(r.id);
    db.prepare('UPDATE content_items SET parent_id = NULL WHERE parent_id = ?').run(r.id);
    audit?.log('content.trash', { user, entity: r.collection, id: r.id });
    return { trashed: true };
  }
  function restore(id, user) {
    const r = rowOf(id);
    if (!r || !r.deleted_at) throw new ContentError('Not found in the trash', 404);
    const clash = ['en', 'fr'].some(l => r[`slug_${l}`] && db.prepare(`SELECT 1 FROM content_items WHERE collection = ? AND slug_${l} = ? AND deleted_at IS NULL AND id != ?`).get(r.collection, r[`slug_${l}`], r.id));
    if (clash) db.prepare('UPDATE content_items SET slug_en = slug_en || ?, slug_fr = slug_fr || ? WHERE id = ?').run(`-${r.id}`, `-${r.id}`, r.id);
    db.prepare("UPDATE content_items SET deleted_at = NULL, status = CASE WHEN status = 'published' THEN 'hidden' ELSE status END WHERE id = ?").run(r.id);
    audit?.log('content.restore', { user, entity: r.collection, id: r.id });
    return get(r.id);
  }
  function destroy(id, confirm, user) {
    const r = rowOf(id);
    if (!r) throw new ContentError('Not found', 404);
    if (!r.deleted_at) throw new ContentError('Move the item to the trash first.', 409);
    if (confirm !== 'DELETE') throw new ContentError('Permanent deletion needs explicit confirmation (type DELETE)');
    if (r.system_key && COLLECTIONS[r.collection]?.system) throw new ContentError('System pages cannot be deleted', 409);
    tx(db, () => {
      db.prepare('DELETE FROM media_refs WHERE owner = ?').run(`content:${r.id}`);
      db.prepare('DELETE FROM content_items WHERE id = ?').run(r.id);
    });
    audit?.log('content.delete', { user, entity: r.collection, id: r.id });
    return { deleted: true };
  }
  function duplicate(id, user) {
    const it = get(id);
    const d = def(it.collection);
    const data = structuredClone(it.data);
    const t = data[d.titleField];
    if (t && typeof t === 'object') { t.en = t.en ? `${t.en} (copy)` : t.en; t.fr = t.fr ? `${t.fr} (copie)` : t.fr; }
    return create(it.collection, { data, slug_en: it.slug_en ? `${it.slug_en}-copy` : undefined, slug_fr: it.slug_fr ? `${it.slug_fr}-copie` : undefined }, user, { status: d.statuses.includes('draft') ? 'draft' : 'hidden' });
  }

  function rollback(revisionId, user) {
    const rev = getRevision(revisionId);
    if (!rev) throw new ContentError('Revision not found', 404);
    const data = JSON.parse(rev.data_json);
    if (rev.entity === 'settings') {
      if (!SINGLETONS[rev.entity_id]) throw new ContentError('This revision cannot be restored here', 400);
      const out = saveSingleton(rev.entity_id, data, user, { note: `Restored revision #${rev.id}` });
      audit?.log('content.rollback', { user, entity: 'settings', id: rev.entity_id, details: { revision: rev.id } });
      return out;
    }
    if (rev.entity === 'content') {
      const out = update(Number(rev.entity_id), { data, note: `Restored revision #${rev.id}` }, user);
      audit?.log('content.rollback', { user, entity: out.collection, id: out.id, details: { revision: rev.id } });
      return out;
    }
    throw new ContentError('This revision cannot be restored here', 400);
  }

  // ---------- Public helpers ----------
  const L = (v, lang) => {
    if (v == null) return '';
    if (typeof v !== 'object' || Array.isArray(v)) return v;
    const a = v[lang], b = v[lang === 'fr' ? 'en' : 'fr'];
    const empty = x => x == null || x === '' || (Array.isArray(x) && !x.length);
    return empty(a) ? (empty(b) ? (Array.isArray(a) ? [] : '') : b) : a;
  };
  const listPublic = (collection, { parent } = {}) => db.prepare(`SELECT * FROM content_items WHERE collection = ? AND status = 'published' AND deleted_at IS NULL ${parent === null ? 'AND parent_id IS NULL' : ''} ORDER BY sort_order, id`)
    .all(collection).map(hydrate);
  function findBySlug(collection, lang, slug, { allowUnpublished = false } = {}) {
    const cols = Array.isArray(collection) ? collection : [collection];
    const r = db.prepare(`SELECT * FROM content_items WHERE collection IN (${cols.map(() => '?').join(',')}) AND slug_${lang === 'fr' ? 'fr' : 'en'} = ? AND deleted_at IS NULL ${allowUnpublished ? '' : "AND status = 'published'"}`).get(...cols, String(slug));
    return hydrate(r);
  }
  const bySystemKey = (collection, key) => hydrate(db.prepare('SELECT * FROM content_items WHERE collection = ? AND system_key = ? AND deleted_at IS NULL').get(collection, key));

  /** Search across content for the admin global search. */
  function search(q) {
    const like = `%${String(q).slice(0, 100)}%`;
    return db.prepare('SELECT * FROM content_items WHERE deleted_at IS NULL AND data_json LIKE ? ORDER BY updated_at DESC LIMIT 30').all(like).map(hydrate)
      .map(it => ({ id: it.id, collection: it.collection, status: it.status, title: L(it.data[COLLECTIONS[it.collection]?.titleField], 'en') || L(it.data[COLLECTIONS[it.collection]?.titleField], 'fr') }));
  }

  return {
    COLLECTIONS, SINGLETONS, BLOCKS, cleanLink, validateFields, completeness, mediaIds,
    getSingleton, saveSingleton, getHomeSections, saveHomeSections, moveClientsSection,
    list, get, create, update, setStatus, reorder, softDelete, restore, destroy, duplicate, pathFor, addRedirect,
    listRevisions, getRevision, addRevision, rollback, listPublic, findBySlug, bySystemKey, search, L,
  };
}

module.exports = { createContentService, ContentError, cleanLink, RESERVED_SLUGS };
