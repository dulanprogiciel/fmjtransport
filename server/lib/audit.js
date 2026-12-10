'use strict';
/** Append-only audit log. Details are redacted: no passwords, tokens or document contents are ever stored. */
const { redact, truncateIp } = require('./security');

function createAuditService(db) {
  const insert = db.prepare('INSERT INTO audit_log (user_id, user_email, action, entity, entity_id, details_json, ip) VALUES (?, ?, ?, ?, ?, ?, ?)');

  /** log('content.update', { req | user, entity, id, details }) */
  function log(action, { req, user, entity = '', id = '', details = {} } = {}) {
    const u = user || req?.user || null;
    try {
      insert.run(u?.id ?? null, u?.email || '', String(action), String(entity), String(id ?? ''), JSON.stringify(redact(details)), req ? truncateIp(req.ip) : null);
    } catch (e) { console.error('[fmj] audit log write failed:', e.message); }
  }

  function list({ q, action, entity, userId, from, to, limit = 50, offset = 0 } = {}) {
    const where = [];
    const args = [];
    if (action) { where.push('action LIKE ?'); args.push(`${String(action).replace(/[%_]/g, '')}%`); }
    if (entity) { where.push('entity = ?'); args.push(String(entity)); }
    if (userId) { where.push('user_id = ?'); args.push(Number(userId)); }
    if (from) { where.push('at >= ?'); args.push(String(from)); }
    if (to) { where.push('at <= ?'); args.push(`${String(to)}T23:59:59.999Z`); }
    if (q) { where.push('(user_email LIKE ? OR action LIKE ? OR entity_id LIKE ? OR details_json LIKE ?)'); args.push(...Array(4).fill(`%${String(q).slice(0, 100)}%`)); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = db.prepare(`SELECT COUNT(*) n FROM audit_log ${w}`).get(...args).n;
    const items = db.prepare(`SELECT * FROM audit_log ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args, Math.min(Number(limit) || 50, 500), Math.max(Number(offset) || 0, 0))
      .map(r => ({ ...r, details: JSON.parse(r.details_json || '{}'), details_json: undefined }));
    return { items, total };
  }

  const actions = () => db.prepare('SELECT DISTINCT action FROM audit_log ORDER BY action').all().map(r => r.action);
  return { log, list, actions };
}

module.exports = { createAuditService };
