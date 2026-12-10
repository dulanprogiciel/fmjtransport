'use strict';
/** Wall-clock helpers for America/Toronto scheduling. Comparing wall-clock strings keeps schedules correct across DST. */
const TZ = 'America/Toronto';

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Returns "YYYY-MM-DDTHH:mm" for the given instant in America/Toronto. */
function torontoWallClock(date = new Date()) {
  const p = Object.fromEntries(fmt.formatToParts(date).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const WALL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/**
 * Whether `now` falls inside [start, end] (inclusive), both wall-clock strings in America/Toronto.
 * With repeatAnnually, only month/day/time are compared, and ranges that cross New Year wrap around.
 */
function inSchedule({ start, end, repeatAnnually }, now = new Date()) {
  if (!WALL_RE.test(start || '') || !WALL_RE.test(end || '')) return false;
  const wall = torontoWallClock(now);
  if (!repeatAnnually) return wall >= start && wall <= end;
  const s = start.slice(5), e = end.slice(5), w = wall.slice(5);
  return s <= e ? (w >= s && w <= e) : (w >= s || w <= e);
}

module.exports = { TZ, torontoWallClock, inSchedule, WALL_RE };
