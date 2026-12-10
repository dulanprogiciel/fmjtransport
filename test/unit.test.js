'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { inSchedule, torontoWallClock } = require('../server/lib/timezone');
const { christmasDefaults, validateChristmas, isChristmasActive, publicChristmasPayload } = require('../server/lib/seasonal');
const { sniff, imageSize, slugify, svgIsSafe } = require('../server/lib/files');

test('Toronto wall clock handles EST and EDT', () => {
  assert.equal(torontoWallClock(new Date('2026-12-01T05:00:00Z')), '2026-12-01T00:00'); // EST (UTC-5)
  assert.equal(torontoWallClock(new Date('2026-07-01T04:00:00Z')), '2026-07-01T00:00'); // EDT (UTC-4)
});

test('annual schedule Dec 1 to Jan 2 wraps over New Year in America/Toronto', () => {
  const s = { start: '2026-12-01T00:00', end: '2027-01-02T23:59', repeatAnnually: true };
  assert.equal(inSchedule(s, new Date('2026-11-30T23:00:00-05:00')), false);
  assert.equal(inSchedule(s, new Date('2026-12-01T00:00:00-05:00')), true);
  assert.equal(inSchedule(s, new Date('2026-12-25T12:00:00-05:00')), true);
  assert.equal(inSchedule(s, new Date('2027-01-02T23:59:00-05:00')), true);
  assert.equal(inSchedule(s, new Date('2027-01-03T00:00:00-05:00')), false);
  assert.equal(inSchedule(s, new Date('2030-12-15T12:00:00-05:00')), true, 'repeats in later years');
  // 2026-12-01 03:00 UTC is still Nov 30 in Toronto
  assert.equal(inSchedule(s, new Date('2026-12-01T03:00:00Z')), false);
});

test('one-time schedule activates and deactivates automatically', () => {
  const s = { start: '2026-12-10T08:00', end: '2026-12-20T17:00', repeatAnnually: false };
  assert.equal(inSchedule(s, new Date('2026-12-10T07:59:00-05:00')), false);
  assert.equal(inSchedule(s, new Date('2026-12-10T08:00:00-05:00')), true);
  assert.equal(inSchedule(s, new Date('2026-12-20T17:01:00-05:00')), false);
  assert.equal(inSchedule(s, new Date('2027-12-15T12:00:00-05:00')), false, 'does not repeat');
});

test('defaults: enabled, scheduled Dec 1 - Jan 2, active in December 2026', () => {
  const d = christmasDefaults();
  assert.equal(d.enabled, true);
  assert.equal(d.activationMode, 'scheduled');
  assert.equal(d.schedule.repeatAnnually, true);
  assert.equal(isChristmasActive(d, new Date('2026-12-09T12:00:00-05:00')), true);
  assert.equal(isChristmasActive(d, new Date('2027-03-01T12:00:00-05:00')), false);
  assert.match(d.greeting.en, /Merry Christmas & Happy Holidays from the FMJ Transport Family/);
  assert.match(d.greeting.fr, /Joyeux Noël et joyeuses Fêtes/);
});

test('manual mode and disabled mode', () => {
  const d = { ...christmasDefaults(), activationMode: 'manual' };
  assert.equal(isChristmasActive(d, new Date('2027-06-01T12:00:00-04:00')), true);
  assert.equal(isChristmasActive({ ...d, enabled: false }, new Date()), false);
  assert.deepEqual(publicChristmasPayload({ ...d, enabled: false }), { active: false });
});

test('validation rejects bad values and keeps good ones', () => {
  assert.throws(() => validateChristmas({ snow: { intensity: 'blizzard' } }), e => e.errors.some(x => x.includes('intensity')));
  assert.throws(() => validateChristmas({ snow: { speed: 10 } }), e => e.errors.some(x => x.includes('speed')));
  assert.throws(() => validateChristmas({ schedule: { start: 'tomorrow' } }), e => e.status === 400);
  assert.throws(() => validateChristmas({ schedule: { start: '2026-12-20T00:00', end: '2026-12-10T00:00', repeatAnnually: false } }));
  assert.throws(() => validateChristmas({ greeting: { en: '' } }));
  const v = validateChristmas({ snow: { intensity: 'heavy', size: 1.5 }, effects: { lights: false }, displayLocation: 'all' });
  assert.equal(v.snow.intensity, 'heavy');
  assert.equal(v.snow.size, 1.5);
  assert.equal(v.effects.lights, false);
  assert.equal(v.effects.snow, true);
  assert.equal(v.displayLocation, 'all');
});

test('file sniffing and image sizes', () => {
  const fs = require('node:fs');
  const buf = fs.readFileSync(require('node:path').join(__dirname, '..', 'seed', 'events', 'christmas-2026', 'christmas-2026-01-group-dinner.jpg'));
  assert.equal(sniff(buf, 'a.jpg').mime, 'image/jpeg');
  assert.deepEqual(imageSize(buf), { width: 1536, height: 1152 });
  assert.equal(sniff(Buffer.from('%PDF-1.7 hello world'), 'a.pdf').kind, 'document');
  assert.equal(sniff(Buffer.from('<script>alert(1)</script>'), 'a.jpg'), null);
  assert.equal(slugify('FMJ Transport — Célébration de Noël 2026'), 'fmj-transport-celebration-de-noel-2026');
  assert.equal(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 60"><path d="M0 0h10"/></svg>'), 'logo.svg').mime, 'image/svg+xml');
  assert.deepEqual(imageSize(Buffer.from('<svg viewBox="0 0 240 60"></svg>')), { width: 240, height: 60 });
  assert.equal(svgIsSafe(Buffer.from('<svg><script>alert(1)</script></svg>')), false);
  assert.equal(svgIsSafe(Buffer.from('<svg onload="x()"></svg>')), false);
  assert.equal(svgIsSafe(Buffer.from('<svg><image href="https://evil.example/x.png"/></svg>')), false);
});
