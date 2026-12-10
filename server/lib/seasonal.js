'use strict';
const { inSchedule, torontoWallClock, WALL_RE, TZ } = require('./timezone');

const GREETING_EN = 'Merry Christmas & Happy Holidays from the FMJ Transport Family.';
const GREETING_FR = "Joyeux Noël et joyeuses Fêtes de la part de toute l'équipe de FMJ Transport.";

/** Default Christmas settings for the December 2026 release: on, scheduled Dec 1 to Jan 2, repeating yearly. */
function christmasDefaults() {
  return {
    enabled: true,
    activationMode: 'scheduled',
    schedule: { start: '2026-12-01T00:00', end: '2027-01-02T23:59', repeatAnnually: true },
    effects: { snow: true, santaHat: true, lights: true, greeting: true },
    snow: { intensity: 'medium', size: 1, speed: 1, opacity: 0.85 },
    santaHat: { speed: 1 },
    greeting: { en: GREETING_EN, fr: GREETING_FR },
    displayLocation: 'homepage',
    mobileLite: true,
  };
}

class ValidationError extends Error {
  constructor(errors) { super('Validation failed'); this.errors = errors; this.status = 400; }
}

const num = (v, min, max, name, errors) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) { errors.push(`${name} must be between ${min} and ${max}`); return min; }
  return Math.round(n * 100) / 100;
};
const bool = v => v === true || v === 'true' || v === 1 || v === '1';
const oneOf = (v, list, name, errors) => { if (!list.includes(v)) errors.push(`${name} must be one of: ${list.join(', ')}`); return v; };
const text = (v, max, name, errors) => {
  const s = String(v ?? '').trim();
  if (!s) errors.push(`${name} is required`);
  if (s.length > max) errors.push(`${name} must be at most ${max} characters`);
  return s;
};

/** Validate a full settings object (merged over defaults) and return a normalized copy. Throws ValidationError. */
function validateChristmas(input, base = christmasDefaults()) {
  const i = input || {};
  const errors = [];
  const sch = { ...base.schedule, ...(i.schedule || {}) };
  const out = {
    enabled: bool(i.enabled ?? base.enabled),
    activationMode: oneOf(i.activationMode ?? base.activationMode, ['manual', 'scheduled'], 'activationMode', errors),
    schedule: { start: String(sch.start), end: String(sch.end), repeatAnnually: bool(sch.repeatAnnually) },
    effects: Object.fromEntries(['snow', 'santaHat', 'lights', 'greeting'].map(k => [k, bool({ ...base.effects, ...(i.effects || {}) }[k])])),
    snow: (() => {
      const s = { ...base.snow, ...(i.snow || {}) };
      return {
        intensity: oneOf(s.intensity, ['light', 'medium', 'heavy'], 'snow.intensity', errors),
        size: num(s.size, 0.5, 2, 'snow.size', errors),
        speed: num(s.speed, 0.25, 3, 'snow.speed', errors),
        opacity: num(s.opacity, 0.1, 1, 'snow.opacity', errors),
      };
    })(),
    santaHat: { speed: num({ ...base.santaHat, ...(i.santaHat || {}) }.speed, 0.25, 3, 'santaHat.speed', errors) },
    greeting: (() => {
      const g = { ...base.greeting, ...(i.greeting || {}) };
      return { en: text(g.en, 240, 'greeting.en', errors), fr: text(g.fr, 240, 'greeting.fr', errors) };
    })(),
    displayLocation: oneOf(i.displayLocation ?? base.displayLocation, ['homepage', 'all'], 'displayLocation', errors),
    mobileLite: bool(i.mobileLite ?? base.mobileLite),
  };
  if (!WALL_RE.test(out.schedule.start)) errors.push('schedule.start must be YYYY-MM-DDTHH:mm');
  if (!WALL_RE.test(out.schedule.end)) errors.push('schedule.end must be YYYY-MM-DDTHH:mm');
  if (!out.schedule.repeatAnnually && out.schedule.start > out.schedule.end) errors.push('schedule.end must be after schedule.start');
  if (errors.length) throw new ValidationError(errors);
  return out;
}

function isChristmasActive(s, now = new Date()) {
  if (!s || !s.enabled) return false;
  if (s.activationMode === 'manual') return true;
  return inSchedule(s.schedule, now);
}

/** What the public website receives: only what it needs to render, never admin metadata. */
function publicChristmasPayload(s, now = new Date()) {
  const active = isChristmasActive(s, now);
  if (!active) return { active: false };
  return {
    active: true,
    effects: s.effects,
    snow: s.snow,
    santaHat: s.santaHat,
    greeting: s.greeting,
    displayLocation: s.displayLocation,
    mobileLite: s.mobileLite,
  };
}

function createSeasonalService(db) {
  const themeId = () => db.prepare("SELECT id FROM seasonal_themes WHERE key = 'christmas'").get()?.id;

  function ensure() {
    let id = themeId();
    if (!id) id = Number(db.prepare("INSERT INTO seasonal_themes (key, name) VALUES ('christmas', 'Christmas')").run().lastInsertRowid);
    const row = db.prepare('SELECT 1 FROM seasonal_theme_settings WHERE theme_id = ?').get(id);
    if (!row) db.prepare('INSERT INTO seasonal_theme_settings (theme_id, settings_json) VALUES (?, ?)').run(id, JSON.stringify(christmasDefaults()));
  }

  function get() {
    const row = db.prepare('SELECT s.settings_json, s.updated_at, s.updated_by FROM seasonal_theme_settings s WHERE theme_id = ?').get(themeId());
    const settings = row ? validateChristmas(JSON.parse(row.settings_json)) : christmasDefaults();
    return { settings, updatedAt: row?.updated_at || null, updatedBy: row?.updated_by || null };
  }

  function save(input, userId) {
    const settings = validateChristmas(input, get().settings);
    db.prepare("UPDATE seasonal_theme_settings SET settings_json = ?, updated_at = datetime('now'), updated_by = ? WHERE theme_id = ?")
      .run(JSON.stringify(settings), userId ?? null, themeId());
    return settings;
  }

  function reset(userId) { return save(christmasDefaults(), userId); }

  function status(now = new Date()) {
    const { settings } = get();
    return { active: isChristmasActive(settings, now), torontoNow: torontoWallClock(now), timezone: TZ };
  }

  return { ensure, get, save, reset, status };
}

module.exports = { christmasDefaults, validateChristmas, isChristmasActive, publicChristmasPayload, createSeasonalService, ValidationError, GREETING_EN, GREETING_FR };
