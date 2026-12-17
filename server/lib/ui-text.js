'use strict';
/**
 * "Website text & labels": buttons, form labels and short messages of the public website, in French and English.
 * Only the entries listed in UI_TEXT can be changed. A saved value replaces the default; an empty value restores it.
 * Stored in site_settings under 'uiText' as { key: { en, fr } } holding only the values that differ from the defaults.
 */
const { UI_TEXT, uiDefaults, setUiOverrides } = require('../views/i18n');

const LANGS = ['en', 'fr'];
const MAX = 400;
const KEYS = new Set(UI_TEXT.map(e => e.key));

class UiTextError extends Error {
  constructor(message, errors) { super(message); this.status = 400; if (errors) this.errors = errors; }
}

function createUiTextService(settings, { audit } = {}) {
  const stored = () => {
    const v = settings.get('uiText');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  };

  /** Applies the saved text to the website. Called at start-up and after every save. */
  const load = () => setUiOverrides(stored());

  function list() {
    const defaults = uiDefaults();
    const s = stored();
    return UI_TEXT.map(e => ({ ...e, default: defaults[e.key], value: { en: s[e.key]?.en || '', fr: s[e.key]?.fr || '' } }));
  }

  /** input: { key: { en?, fr? } }. Keys not sent are left as they are. */
  function save(input, user) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new UiTextError('Send the texts to save');
    const defaults = uiDefaults();
    const next = structuredClone(stored());
    const errors = [];
    const changed = [];
    for (const [key, v] of Object.entries(input)) {
      if (!KEYS.has(key)) { errors.push(`Unknown text: ${key}`); continue; }
      if (!v || typeof v !== 'object') continue;
      const label = UI_TEXT.find(e => e.key === key).label;
      const entry = { ...(next[key] || {}) };
      for (const l of LANGS) {
        if (v[l] === undefined) continue;
        // Plain text only: line breaks and control characters become spaces; the website escapes everything it shows.
        const val = String(v[l] ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
        if (val.length > MAX) { errors.push(`${label} (${l.toUpperCase()}): at most ${MAX} characters`); continue; }
        if (val && /\{n\}/.test(defaults[key][l]) && !val.includes('{n}')) { errors.push(`${label} (${l.toUpperCase()}): keep {n}, it is replaced by the number`); continue; }
        if (!val || val === defaults[key][l]) delete entry[l]; else entry[l] = val;
      }
      if (JSON.stringify(entry) !== JSON.stringify(next[key] || {})) changed.push(key);
      if (Object.keys(entry).length) next[key] = entry; else delete next[key];
    }
    if (errors.length) throw new UiTextError('Validation failed', errors);
    if (changed.length) {
      settings.set('uiText', next, user?.id);
      load();
      audit?.log('settings.update', { user, entity: 'settings', id: 'uiText', details: { changed: changed.slice(0, 60) } });
    }
    return { items: list(), changed };
  }

  return { load, list, save };
}

module.exports = { createUiTextService, UiTextError };
