'use strict';
const { slugify } = require('./files');
const { tx } = require('../db');

class EventError extends Error {
  constructor(message, status = 400, errors) { super(message); this.status = status; if (errors) this.errors = errors; }
}

const LOCALES = ['en', 'fr'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function createEventService(db, media) {
  // ---------- Categories ----------
  const listCategories = () => db.prepare('SELECT * FROM event_categories ORDER BY sort_order, name_en').all();

  function saveCategory(data, id) {
    const name_en = String(data.name_en || '').trim();
    const name_fr = String(data.name_fr || '').trim();
    if (!name_en || !name_fr) throw new EventError('English and French category names are required');
    if (name_en.length > 80 || name_fr.length > 80) throw new EventError('Category names must be at most 80 characters');
    const slug = slugify(data.slug || name_en);
    const sort = Number.isFinite(Number(data.sort_order)) ? Number(data.sort_order) : 0;
    const clash = db.prepare('SELECT id FROM event_categories WHERE slug = ? AND id != ?').get(slug, Number(id) || 0);
    if (clash) throw new EventError('A category with this name already exists', 409);
    if (id) {
      const r = db.prepare('UPDATE event_categories SET slug = ?, name_en = ?, name_fr = ?, sort_order = ? WHERE id = ?').run(slug, name_en, name_fr, sort, Number(id));
      if (!r.changes) throw new EventError('Category not found', 404);
      return db.prepare('SELECT * FROM event_categories WHERE id = ?').get(Number(id));
    }
    const newId = db.prepare('INSERT INTO event_categories (slug, name_en, name_fr, sort_order) VALUES (?, ?, ?, ?)').run(slug, name_en, name_fr, sort).lastInsertRowid;
    return db.prepare('SELECT * FROM event_categories WHERE id = ?').get(newId);
  }

  function deleteCategory(id) {
    const r = db.prepare('DELETE FROM event_categories WHERE id = ?').run(Number(id));
    if (!r.changes) throw new EventError('Category not found', 404);
    return { deleted: true };
  }

  // ---------- Events ----------
  function uniqueSlug(locale, wanted, eventId) {
    const base = slugify(wanted);
    let slug = base;
    for (let n = 2; db.prepare('SELECT 1 FROM event_translations WHERE locale = ? AND slug = ? AND event_id != ?').get(locale, slug, eventId || 0); n++) slug = `${base}-${n}`;
    return slug;
  }

  function validate(data, existing) {
    const errors = [];
    const tr = {};
    for (const loc of LOCALES) {
      const src = { ...(existing?.translations?.[loc] || {}), ...((data.translations || {})[loc] || {}) };
      const t = {
        title: String(src.title || '').trim(),
        slug: String(src.slug || '').trim(),
        summary: String(src.summary || '').trim(),
        description: String(src.description || '').trim(),
        seo_title: String(src.seo_title || '').trim(),
        seo_description: String(src.seo_description || '').trim(),
      };
      if (!t.title) errors.push(`${loc.toUpperCase()} title is required`);
      if (t.title.length > 160) errors.push(`${loc.toUpperCase()} title must be at most 160 characters`);
      if (t.summary.length > 400) errors.push(`${loc.toUpperCase()} summary must be at most 400 characters`);
      if (t.description.length > 20000) errors.push(`${loc.toUpperCase()} description is too long`);
      if (t.seo_title.length > 70) errors.push(`${loc.toUpperCase()} SEO title must be at most 70 characters`);
      if (t.seo_description.length > 170) errors.push(`${loc.toUpperCase()} SEO description must be at most 170 characters`);
      tr[loc] = t;
    }
    const pick = (k, d) => (data[k] !== undefined ? data[k] : existing ? existing[k] : d);
    const event_date = pick('event_date', null) ? String(pick('event_date')).trim() : null;
    if (event_date && (!DATE_RE.test(event_date) || Number.isNaN(Date.parse(event_date)))) errors.push('Event date must be YYYY-MM-DD');
    const location = pick('location', null) ? String(pick('location')).trim().slice(0, 200) : null;
    let event_year = pick('event_year', null);
    event_year = event_year === null || event_year === '' ? (event_date ? Number(event_date.slice(0, 4)) : null) : Number(event_year);
    if (event_year !== null && (!Number.isInteger(event_year) || event_year < 1990 || event_year > 2100)) errors.push('Year must be between 1990 and 2100');
    const category_id = pick('category_id', null) ? Number(pick('category_id')) : null;
    if (category_id && !db.prepare('SELECT 1 FROM event_categories WHERE id = ?').get(category_id)) errors.push('Category does not exist');
    if (errors.length) throw new EventError('Validation failed', 400, errors);
    return {
      tr, event_date, location, event_year, category_id,
      featured: pick('featured', 0) === true || pick('featured', 0) === 1 || pick('featured', 0) === 'true' ? 1 : 0,
      photo_permission_confirmed: [true, 1, 'true'].includes(pick('photo_permission_confirmed', 0)) ? 1 : 0,
    };
  }

  function writeTranslations(eventId, tr) {
    for (const loc of LOCALES) {
      const t = tr[loc];
      const slug = uniqueSlug(loc, t.slug || t.title, eventId);
      db.prepare(`INSERT INTO event_translations (event_id, locale, title, slug, summary, description, seo_title, seo_description)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(event_id, locale) DO UPDATE SET title = excluded.title, slug = excluded.slug,
        summary = excluded.summary, description = excluded.description, seo_title = excluded.seo_title, seo_description = excluded.seo_description`)
        .run(eventId, loc, t.title, slug, t.summary, t.description, t.seo_title, t.seo_description);
    }
  }

  function create(data, userId) {
    const v = validate(data);
    return tx(db, () => {
      const id = Number(db.prepare(`INSERT INTO company_events (category_id, status, event_year, event_date, location, featured, photo_permission_confirmed, created_by, updated_by)
        VALUES (?, 'draft', ?, ?, ?, ?, ?, ?, ?)`).run(v.category_id, v.event_year, v.event_date, v.location, v.featured, v.photo_permission_confirmed, userId ?? null, userId ?? null).lastInsertRowid);
      writeTranslations(id, v.tr);
      if (data.media) setMediaInner(id, data.media);
      return get(id);
    });
  }

  function update(id, data, userId) {
    const existing = get(id);
    if (!existing) throw new EventError('Event not found', 404);
    const v = validate(data, existing);
    return tx(db, () => {
      db.prepare(`UPDATE company_events SET category_id = ?, event_year = ?, event_date = ?, location = ?, featured = ?, photo_permission_confirmed = ?,
        updated_at = datetime('now'), updated_by = ? WHERE id = ?`).run(v.category_id, v.event_year, v.event_date, v.location, v.featured, v.photo_permission_confirmed, userId ?? null, existing.id);
      if (existing.status === 'published' && !v.photo_permission_confirmed) {
        db.prepare("UPDATE company_events SET status = 'draft' WHERE id = ?").run(existing.id);
      }
      writeTranslations(existing.id, v.tr);
      if (data.media) setMediaInner(existing.id, data.media);
      return get(existing.id);
    });
  }

  function setStatus(id, status, userId) {
    const e = get(id);
    if (!e) throw new EventError('Event not found', 404);
    if (!['draft', 'published', 'archived'].includes(status)) throw new EventError('Status must be draft, published or archived');
    if (status === 'published') {
      if (!e.photo_permission_confirmed) throw new EventError('Confirm permission to use the event photographs before publishing', 422);
      if (!e.translations.en?.title || !e.translations.fr?.title) throw new EventError('English and French titles are required before publishing', 422);
    }
    db.prepare(`UPDATE company_events SET status = ?, published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, datetime('now')) ELSE published_at END,
      featured = CASE WHEN ? = 'archived' THEN 0 ELSE featured END, updated_at = datetime('now'), updated_by = ? WHERE id = ?`).run(status, status, status, userId ?? null, e.id);
    return get(e.id);
  }

  /** Deletes the event and its media links. Media records and files are kept. */
  function remove(id) {
    const r = db.prepare('DELETE FROM company_events WHERE id = ?').run(Number(id));
    if (!r.changes) throw new EventError('Event not found', 404);
    return { deleted: true, mediaKept: true };
  }

  /** Replace the event's images/videos/documents (in order) and cover. */
  function setMediaInner(eventId, { images, videos, documents, cover_media_id }) {
    const groups = { image: images, video: videos, document: documents };
    for (const [kind, ids] of Object.entries(groups)) {
      if (!Array.isArray(ids)) continue;
      const clean = [...new Set(ids.map(Number).filter(Boolean))];
      for (const mid of clean) {
        const m = media.get(mid);
        if (!m) throw new EventError(`Media #${mid} not found`, 400);
        if (m.resource_type !== kind) throw new EventError(`Media #${mid} is a ${m.resource_type}, not a ${kind}`, 400);
      }
      db.prepare('DELETE FROM event_media WHERE event_id = ? AND kind = ?').run(eventId, kind);
      clean.forEach((mid, i) => db.prepare('INSERT INTO event_media (event_id, media_id, kind, sort_order) VALUES (?, ?, ?, ?)').run(eventId, mid, kind, i));
    }
    if (cover_media_id !== undefined) {
      const cid = cover_media_id ? Number(cover_media_id) : null;
      if (cid) {
        const m = media.get(cid);
        if (!m || m.resource_type !== 'image') throw new EventError('Cover must be an image from the media library', 400);
      }
      db.prepare('UPDATE company_events SET cover_media_id = ? WHERE id = ?').run(cid, eventId);
    }
    // Keep a cover when there are images but none chosen.
    const ev = db.prepare('SELECT cover_media_id FROM company_events WHERE id = ?').get(eventId);
    if (!ev.cover_media_id) {
      const first = db.prepare("SELECT media_id FROM event_media WHERE event_id = ? AND kind = 'image' ORDER BY sort_order LIMIT 1").get(eventId);
      if (first) db.prepare('UPDATE company_events SET cover_media_id = ? WHERE id = ?').run(first.media_id, eventId);
    }
  }

  function setMedia(id, data, userId) {
    const e = get(id);
    if (!e) throw new EventError('Event not found', 404);
    tx(db, () => {
      setMediaInner(e.id, data);
      db.prepare("UPDATE company_events SET updated_at = datetime('now'), updated_by = ? WHERE id = ?").run(userId ?? null, e.id);
    });
    return get(e.id);
  }

  function get(id) {
    const e = db.prepare('SELECT * FROM company_events WHERE id = ?').get(Number(id));
    if (!e) return null;
    const translations = {};
    for (const t of db.prepare('SELECT * FROM event_translations WHERE event_id = ?').all(e.id)) translations[t.locale] = t;
    const links = db.prepare('SELECT media_id, kind FROM event_media WHERE event_id = ? ORDER BY kind, sort_order').all(e.id);
    const byKind = kind => links.filter(l => l.kind === kind).map(l => media.toAdmin(media.get(l.media_id))).filter(Boolean);
    return {
      ...e, featured: Boolean(e.featured), photo_permission_confirmed: Boolean(e.photo_permission_confirmed), translations,
      category: e.category_id ? db.prepare('SELECT * FROM event_categories WHERE id = ?').get(e.category_id) : null,
      cover: e.cover_media_id ? media.toAdmin(media.get(e.cover_media_id)) : null,
      images: byKind('image'), videos: byKind('video'), documents: byKind('document'),
    };
  }

  function listAdmin({ status } = {}) {
    const rows = status
      ? db.prepare('SELECT id FROM company_events WHERE status = ? ORDER BY COALESCE(event_date, created_at) DESC, id DESC').all(status)
      : db.prepare('SELECT id FROM company_events ORDER BY COALESCE(event_date, created_at) DESC, id DESC').all();
    return rows.map(r => {
      const e = get(r.id);
      return { id: e.id, status: e.status, featured: e.featured, event_date: e.event_date, event_year: e.event_year, location: e.location,
        title_en: e.translations.en?.title, title_fr: e.translations.fr?.title, slug_en: e.translations.en?.slug, slug_fr: e.translations.fr?.slug,
        category: e.category, cover: e.cover, image_count: e.images.length, photo_permission_confirmed: e.photo_permission_confirmed, updated_at: e.updated_at };
    });
  }

  // ---------- Public ----------
  function toPublic(e, locale) {
    const t = e.translations[locale] || e.translations.en;
    const other = locale === 'fr' ? 'en' : 'fr';
    const pm = m => media.toPublic(media.get(m.id), locale);
    return {
      id: e.id, status: e.status, title: t.title, slug: t.slug, summary: t.summary || firstParagraph(t.description), description: t.description,
      seoTitle: t.seo_title || t.title, seoDescription: t.seo_description || truncate(t.summary || firstParagraph(t.description), 160),
      alternateSlug: e.translations[other]?.slug || null,
      date: e.event_date, year: e.event_year, location: e.location, featured: e.featured, publishedAt: e.published_at,
      category: e.category ? { slug: e.category.slug, name: locale === 'fr' ? e.category.name_fr : e.category.name_en } : null,
      cover: e.cover ? pm(e.cover) : null,
      images: e.images.map(pm), videos: e.videos.map(pm), documents: e.documents.map(pm),
    };
  }

  function listPublished(locale, { featured, category, limit = 50 } = {}) {
    const where = ["e.status = 'published'"];
    const args = [];
    if (featured) where.push('e.featured = 1');
    if (category) { where.push('c.slug = ?'); args.push(category); }
    const rows = db.prepare(`SELECT e.id FROM company_events e LEFT JOIN event_categories c ON c.id = e.category_id WHERE ${where.join(' AND ')}
      ORDER BY COALESCE(e.event_date, printf('%04d-12-31', e.event_year), e.published_at) DESC, e.id DESC LIMIT ?`).all(...args, Math.min(Number(limit) || 50, 100));
    return rows.map(r => toPublic(get(r.id), locale));
  }

  function findBySlug(locale, slug, { allowUnpublished = false } = {}) {
    const row = db.prepare('SELECT event_id FROM event_translations WHERE locale = ? AND slug = ?').get(locale, String(slug));
    if (!row) return null;
    const e = get(row.event_id);
    if (!e || (e.status !== 'published' && !allowUnpublished)) return null;
    return toPublic(e, locale);
  }

  return { listCategories, saveCategory, deleteCategory, create, update, setStatus, remove, setMedia, get, listAdmin, listPublished, findBySlug, toPublic };
}

function firstParagraph(s) { return String(s || '').split(/\n\s*\n/)[0].trim(); }
function truncate(s, n) { s = String(s || ''); return s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s; }

module.exports = { createEventService, EventError, firstParagraph, truncate };
