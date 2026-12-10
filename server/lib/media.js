'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { sniff, imageSize, slugify, svgIsSafe, documentProblem, extensionProblem, ALLOWED_LABEL } = require('./files');
const images = require('./images');

class MediaError extends Error {
  constructor(message, status = 400, extra = {}) { super(message); this.status = status; Object.assign(this, extra); }
}

/** Local media library: files in STORAGE_DIR/public/media, records in the `media` table. No external service is used. */
function createMediaService(db, config, { scanner, log = () => {} } = {}) {
  const root = config.publicMediaDir;
  const limits = {
    image: config.uploads.maxImageMb * 1024 * 1024,
    video: config.uploads.maxVideoMb * 1024 * 1024,
    document: config.uploads.maxDocumentMb * 1024 * 1024,
  };
  const inside = abs => abs.startsWith(root + path.sep);
  const absOf = rel => { const a = path.join(root, rel); if (!inside(a)) throw new MediaError('Invalid path', 400); return a; };

  const get = id => db.prepare('SELECT * FROM media WHERE id = ?').get(Number(id));

  function list({ type, q, folder, archived, limit = 60, offset = 0 } = {}) {
    const where = [];
    const args = [];
    if (type) { where.push('resource_type = ?'); args.push(String(type)); }
    if (folder !== undefined && folder !== '') { where.push('folder = ?'); args.push(String(folder)); }
    if (archived === '1' || archived === true) where.push('archived = 1');
    else if (archived !== 'all') where.push('archived = 0');
    if (q) { where.push('(original_filename LIKE ? OR title LIKE ? OR alt_en LIKE ? OR alt_fr LIKE ? OR caption_en LIKE ? OR caption_fr LIKE ?)'); args.push(...Array(6).fill(`%${String(q).slice(0, 100)}%`)); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = db.prepare(`SELECT COUNT(*) n FROM media ${w}`).get(...args).n;
    const items = db.prepare(`SELECT * FROM media ${w} ORDER BY uploaded_at DESC, id DESC LIMIT ? OFFSET ?`).all(...args, Math.min(Number(limit) || 60, 200), Math.max(Number(offset) || 0, 0));
    return { items: items.map(toAdmin), total };
  }
  const folders = () => db.prepare("SELECT folder, COUNT(*) n FROM media WHERE folder != '' GROUP BY folder ORDER BY folder").all();

  /** Where a file is used, and whether that place is live on the public website. */
  function usage(id) {
    id = Number(id);
    const ev = db.prepare(`SELECT DISTINCT e.id, t.title, 'event' AS kind, (e.status = 'published') AS live FROM company_events e LEFT JOIN event_translations t ON t.event_id = e.id AND t.locale = 'en'
      WHERE e.cover_media_id = ? OR e.id IN (SELECT event_id FROM event_media WHERE media_id = ?)`).all(id, id);
    const cl = db.prepare("SELECT id, name AS title, 'client' AS kind, (visible = 1 AND archived = 0) AS live FROM clients WHERE logo_media_id = ?").all(id);
    const refs = db.prepare('SELECT owner FROM media_refs WHERE media_id = ?').all(id).map(r => {
      const [kind, key] = r.owner.split(':');
      if (kind === 'content') {
        const c = db.prepare('SELECT id, collection, status, deleted_at, data_json FROM content_items WHERE id = ?').get(Number(key));
        if (!c) return null;
        let title = '';
        try { const d = JSON.parse(c.data_json); title = d.title?.en || d.title?.fr || d.name?.en || d.label?.en || ''; } catch { /* ignore */ }
        return { id: c.id, title: title || `${c.collection} #${c.id}`, kind: c.collection, live: c.status === 'published' && !c.deleted_at ? 1 : 0 };
      }
      return { id: key, title: key, kind: 'settings', live: 1 };
    }).filter(Boolean);
    const posters = db.prepare("SELECT id, original_filename AS title, 'video poster' AS kind, 0 AS live FROM media WHERE poster_media_id = ?").all(id);
    return [...ev, ...cl, ...refs, ...posters].map(u => ({ ...u, live: Boolean(u.live) }));
  }

  const encodePath = rel => rel.split('/').map(encodeURIComponent).join('/');
  function urlFor(m) {
    if (!m) return null;
    if (m.storage === 'local' && m.local_path) return `/media/${encodePath(m.local_path)}`;
    return m.secure_url || null; // legacy record kept by migration 004 (not stored locally)
  }
  function variants(m) {
    if (!m?.variants_json) return null;
    try { return JSON.parse(m.variants_json); } catch { return null; }
  }
  function srcsetOf(m) {
    const v = variants(m);
    return v?.widths?.length ? v.widths.map(x => `/media/${encodePath(x.path)} ${x.w}w`).join(', ') : '';
  }

  function toAdmin(m) {
    if (!m) return null;
    const { checksum_sha256, variants_json, ...rest } = m;
    const url = urlFor(m);
    const v = variants(m);
    return { ...rest, archived: Boolean(m.archived), url, src: url, full: url, thumb: v?.thumb ? `/media/${encodePath(v.thumb)}` : url, srcset: srcsetOf(m), hasVariants: Boolean(v) };
  }

  function toPublic(m, locale = 'en') {
    if (!m) return null;
    const url = urlFor(m);
    const v = variants(m);
    const poster = m.poster_media_id ? get(m.poster_media_id) : null;
    return {
      id: m.id, type: m.resource_type, url, src: url, full: url, thumb: v?.thumb ? `/media/${encodePath(v.thumb)}` : url, srcset: srcsetOf(m),
      width: m.width, height: m.height, mime: m.mime_type,
      alt: locale === 'fr' ? (m.alt_fr || m.alt_en) : (m.alt_en || m.alt_fr),
      caption: locale === 'fr' ? (m.caption_fr || m.caption_en) : (m.caption_en || m.caption_fr),
      title: m.title || '', filename: m.original_filename, bytes: m.bytes, poster: poster ? urlFor(poster) : null,
    };
  }

  function validateBuffer(buffer, filename, allowed) {
    const t = sniff(buffer, filename);
    if (!t) throw new MediaError(`Unsupported or unrecognised file. Allowed: ${ALLOWED_LABEL}.`, 415);
    const extErr = extensionProblem(filename, t);
    if (extErr) throw new MediaError(extErr, 415);
    if (allowed && !allowed.includes(t.kind)) throw new MediaError(`This field accepts ${allowed.join(' or ')} files only`, 415);
    if (buffer.length > limits[t.kind]) throw new MediaError(`File is too large. Maximum for ${t.kind}s is ${Math.round(limits[t.kind] / 1048576)} MB.`, 413);
    if (t.mime === 'image/svg+xml' && !svgIsSafe(buffer)) throw new MediaError('This SVG contains scripts, event handlers or external references and was refused. Export a plain SVG, PNG or WebP logo.', 415);
    if (t.kind === 'document') { const d = documentProblem(buffer, t); if (d) throw new MediaError(d, 415); }
    return t;
  }

  /** Validates, scans, strips image metadata and writes the file. Returns the row fields for the stored file. */
  async function storeFile(buffer, { filename, folder, t }) {
    let stored = buffer, dims = t.kind === 'image' ? imageSize(buffer) : null;
    if (t.kind === 'image' && images.PROCESSABLE.has(t.mime)) {
      try {
        const s = await images.sanitiseOriginal(buffer, t.mime);
        if (s) { stored = s.buffer; dims = { width: s.width, height: s.height }; }
      } catch (e) { throw new MediaError('This image could not be read. It may be damaged or in an unsupported format.', 415); }
    }
    const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
    const base = `${slugify(path.parse(filename || 'file').name)}-${crypto.randomBytes(4).toString('hex')}`;
    const cleanFolder = String(folder || 'media').split('/').map(s => slugify(s)).filter(Boolean).slice(0, 3).join('/');
    const rel = [cleanFolder, `${base}.${t.ext}`].filter(Boolean).join('/');
    const abs = absOf(rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, stored, { flag: 'wx' });
    let scan = 'not-scanned';
    try { scan = scanner ? await scanner.assertClean(abs) : 'not-scanned'; } catch (e) { fs.rmSync(abs, { force: true }); throw new MediaError(e.message, e.status || 422); }
    let variantsJson = null;
    if (t.kind === 'image' && images.PROCESSABLE.has(t.mime)) {
      try { variantsJson = JSON.stringify(await images.makeVariants(abs, rel, root)); } catch (e) { log(`Could not create image variants for ${rel}: ${e.message}`); }
    }
    return { rel, checksum, dims, bytes: stored.length, scan, variantsJson };
  }

  /** Store an uploaded file locally. Exact duplicates (same SHA-256 as uploaded) return the existing record with duplicate: true. */
  async function createFromBuffer(buffer, { filename, folder = '', uploadedBy, allowed, meta = {}, allowDuplicate = false }) {
    const t = validateBuffer(buffer, filename, allowed);
    const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
    const dup = db.prepare('SELECT * FROM media WHERE checksum_sha256 = ?').get(checksum);
    if (dup && !allowDuplicate) return { media: toAdmin(dup), duplicate: true };
    const f = await storeFile(buffer, { filename, folder, t });
    const row = {
      storage: 'local', local_path: f.rel, resource_type: t.kind, original_filename: String(filename || f.rel).slice(0, 255), mime_type: t.mime, format: t.ext,
      width: f.dims?.width ?? null, height: f.dims?.height ?? null, bytes: f.bytes, checksum_sha256: dup ? null : checksum,
      alt_en: String(meta.alt_en || '').slice(0, 500), alt_fr: String(meta.alt_fr || '').slice(0, 500), caption_en: String(meta.caption_en || '').slice(0, 500), caption_fr: String(meta.caption_fr || '').slice(0, 500),
      uploaded_by: uploadedBy ?? null, folder: String(folder || '').split('/').map(s => slugify(s)).filter(Boolean).join('/').slice(0, 80),
      variants_json: f.variantsJson, scan_status: f.scan,
    };
    return { media: toAdmin(insert(row)), duplicate: false };
  }

  /** Replace the file of an existing record, keeping its ID (so every page using it shows the new file). */
  async function replace(id, buffer, { filename }) {
    const m = get(id);
    if (!m) throw new MediaError('Media not found', 404);
    const t = validateBuffer(buffer, filename, [m.resource_type]);
    const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
    const clash = db.prepare('SELECT id FROM media WHERE checksum_sha256 = ? AND id != ?').get(checksum, m.id);
    const folder = m.local_path ? path.posix.dirname(m.local_path) : 'media';
    const f = await storeFile(buffer, { filename, folder: folder === '.' ? '' : folder, t });
    const old = { path: m.local_path, variants: variants(m) };
    db.prepare(`UPDATE media SET local_path = ?, storage = 'local', original_filename = ?, mime_type = ?, format = ?, width = ?, height = ?, bytes = ?, checksum_sha256 = ?,
      variants_json = ?, scan_status = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(f.rel, String(filename || f.rel).slice(0, 255), t.mime, t.ext, f.dims?.width ?? null, f.dims?.height ?? null, f.bytes, clash ? null : checksum, f.variantsJson, f.scan, m.id);
    removeFiles(old.path, old.variants);
    return toAdmin(get(m.id));
  }

  function insert(row) {
    const cols = Object.keys(row);
    const id = db.prepare(`INSERT INTO media (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map(c => row[c])).lastInsertRowid;
    return get(id);
  }

  /** Text, organisation and poster fields. The stored file name never changes, so links stay valid. */
  function update(id, data) {
    const m = get(id);
    if (!m) throw new MediaError('Media not found', 404);
    const out = {};
    for (const f of ['alt_en', 'alt_fr', 'caption_en', 'caption_fr', 'title']) {
      const v = data[f] === undefined ? m[f] : String(data[f]).trim();
      if (v.length > 500) throw new MediaError(`${f} must be at most 500 characters`);
      out[f] = v;
    }
    out.original_filename = data.original_filename === undefined ? m.original_filename : String(data.original_filename).replace(/[\\/\0<>:"|?*\r\n]+/g, '-').trim().slice(0, 255) || m.original_filename;
    out.folder = data.folder === undefined ? m.folder : String(data.folder).split('/').map(s => slugify(s)).filter(s => s && s !== 'item').slice(0, 3).join('/');
    out.archived = data.archived === undefined ? m.archived : (data.archived === true || data.archived === 1 ? 1 : 0);
    if (out.archived && !m.archived && usage(m.id).some(u => u.live)) throw new MediaError('This file is used on the live website. Remove it from those pages before archiving it.', 409, { usage: usage(m.id) });
    out.poster_media_id = m.poster_media_id;
    if (data.poster_media_id !== undefined) {
      const pid = data.poster_media_id ? Number(data.poster_media_id) : null;
      if (pid) { const p = get(pid); if (!p || p.resource_type !== 'image') throw new MediaError('The poster must be an image from the media library'); }
      if (pid && m.resource_type !== 'video') throw new MediaError('Only videos have a poster image');
      out.poster_media_id = pid;
    }
    const cols = Object.keys(out);
    db.prepare(`UPDATE media SET ${cols.map(c => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...cols.map(c => out[c]), m.id);
    return toAdmin(get(m.id));
  }

  function removeFiles(rel, v) {
    if (!rel) return;
    for (const p of [rel, ...(v?.widths || []).map(x => x.path), v?.thumb].filter(Boolean)) {
      try { fs.rmSync(absOf(p), { force: true }); } catch { /* ignore */ }
    }
  }

  /**
   * Permanent delete. Requires confirm === 'DELETE'. Files used by live (published) content are always refused;
   * files used only by drafts need force === true.
   */
  function remove(id, { confirm, force = false } = {}) {
    const m = get(id);
    if (!m) throw new MediaError('Media not found', 404);
    if (confirm !== 'DELETE') throw new MediaError('Permanent deletion needs explicit confirmation (type DELETE)', 400);
    const used = usage(m.id);
    if (used.some(u => u.live)) throw new MediaError('This file is used on the live website. Remove it from those pages first.', 409, { usage: used });
    if (used.length && !force) throw new MediaError('This file is used by drafts or hidden content. Remove it there first, or confirm forced deletion.', 409, { usage: used });
    db.prepare('UPDATE company_events SET cover_media_id = NULL WHERE cover_media_id = ?').run(m.id);
    db.prepare('DELETE FROM event_media WHERE media_id = ?').run(m.id);
    db.prepare('UPDATE clients SET logo_media_id = NULL WHERE logo_media_id = ?').run(m.id);
    db.prepare('UPDATE media SET poster_media_id = NULL WHERE poster_media_id = ?').run(m.id);
    db.prepare('DELETE FROM media_refs WHERE media_id = ?').run(m.id);
    db.prepare('DELETE FROM media WHERE id = ?').run(m.id);
    if (m.storage === 'local') removeFiles(m.local_path, variants(m));
    return { deleted: true };
  }

  /** Absolute path of a stored file for authenticated download. */
  function filePath(m) {
    if (!m?.local_path) return null;
    const abs = absOf(m.local_path);
    return fs.existsSync(abs) ? abs : null;
  }

  /** Counts records whose file is missing on disk (health check). */
  function audit() {
    const rows = db.prepare('SELECT id, storage, local_path FROM media').all();
    const missing = rows.filter(r => r.storage !== 'local' || !r.local_path || !fs.existsSync(path.join(root, r.local_path))).map(r => r.id);
    return { total: rows.length, missing };
  }

  /** Creates WebP variants for older images that have none (originals are not modified). */
  async function ensureVariants({ limit = 50 } = {}) {
    const rows = db.prepare("SELECT * FROM media WHERE resource_type = 'image' AND variants_json IS NULL AND storage = 'local' AND mime_type IN ('image/jpeg','image/png','image/webp','image/avif') LIMIT ?").all(limit);
    let done = 0;
    for (const m of rows) {
      const abs = filePath(m);
      if (!abs) continue;
      try {
        const v = await images.makeVariants(abs, m.local_path, root);
        db.prepare('UPDATE media SET variants_json = ? WHERE id = ?').run(JSON.stringify(v), m.id);
        done += 1;
      } catch (e) { log(`Could not create variants for media #${m.id}: ${e.message}`); db.prepare("UPDATE media SET variants_json = '{}' WHERE id = ?").run(m.id); }
    }
    return { done, pending: db.prepare("SELECT COUNT(*) n FROM media WHERE resource_type = 'image' AND variants_json IS NULL AND storage = 'local' AND mime_type IN ('image/jpeg','image/png','image/webp','image/avif')").get().n };
  }

  return { get, list, folders, usage, toAdmin, toPublic, urlFor, srcsetOf, createFromBuffer, replace, update, remove, insert, audit, filePath, ensureVariants, validateBuffer, limits };
}

module.exports = { createMediaService, MediaError };
