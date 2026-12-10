'use strict';
/** Website settings (key/value JSON in site_settings). */
const DEFAULTS = {
  navigation: { eventsLink: { enabled: true, label_en: 'Events', label_fr: 'Événements' }, homepageEventsSection: { enabled: true, limit: 3 } },
  developerCredit: { enabled: true, text_en: 'A website by', text_fr: 'Un site Web par', name: 'Dulan Progiciel', url: 'https://www.dulanprogiciel.com' },
};

function createSettingsService(db) {
  function get(key) {
    const row = db.prepare('SELECT value_json FROM site_settings WHERE key = ?').get(key);
    const def = DEFAULTS[key] ? structuredClone(DEFAULTS[key]) : null;
    return row ? deepMerge(def || {}, JSON.parse(row.value_json)) : def;
  }
  function set(key, value, userId) {
    db.prepare(`INSERT INTO site_settings (key, value_json, updated_by) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now'), updated_by = excluded.updated_by`)
      .run(key, JSON.stringify(value), userId ?? null);
    return get(key);
  }
  function setNavigation(input, userId) {
    const cur = get('navigation');
    const ev = { ...cur.eventsLink, ...(input.eventsLink || {}) };
    const sec = { ...cur.homepageEventsSection, ...(input.homepageEventsSection || {}) };
    const errors = [];
    const label_en = String(ev.label_en || '').trim();
    const label_fr = String(ev.label_fr || '').trim();
    if (!label_en || label_en.length > 30) errors.push('English link label is required (max 30 characters)');
    if (!label_fr || label_fr.length > 30) errors.push('French link label is required (max 30 characters)');
    const limit = Number(sec.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 6) errors.push('Homepage events limit must be 1 to 6');
    if (errors.length) { const e = new Error('Validation failed'); e.status = 400; e.errors = errors; throw e; }
    return set('navigation', { eventsLink: { enabled: Boolean(ev.enabled), label_en, label_fr }, homepageEventsSection: { enabled: Boolean(sec.enabled), limit } }, userId);
  }
  function setDeveloperCredit(input, userId) {
    const cur = get('developerCredit');
    const v = { ...cur, ...input };
    const errors = [];
    const out = { enabled: v.enabled === true || v.enabled === 'true' || v.enabled === 1 };
    for (const [k, max] of [['text_en', 60], ['text_fr', 60], ['name', 60]]) {
      out[k] = String(v[k] ?? '').trim();
      if (!out[k] || out[k].length > max) errors.push(`${k} is required (max ${max} characters)`);
    }
    try {
      const raw = String(v.url || '').trim();
      const u = new URL(raw);
      if (!['https:', 'http:'].includes(u.protocol)) throw new Error();
      out.url = raw;
    } catch { errors.push('url must be a full web address starting with https://'); }
    if (errors.length) { const e = new Error('Validation failed'); e.status = 400; e.errors = errors; throw e; }
    return set('developerCredit', out, userId);
  }
  return { get, set, setNavigation, setDeveloperCredit };
}

function deepMerge(a, b) {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null || Array.isArray(b)) return b;
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = deepMerge(a[k], b[k]);
  return out;
}

module.exports = { createSettingsService };
