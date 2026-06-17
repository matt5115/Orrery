// cadence.js — human cadence phrase <-> schedule model, next fire times, and
// launchd StartCalendarInterval. Pure and deterministic (callers pass `now`).
//
// Understood phrases (case-insensitive):
//   "nightly 02:00" / "daily 7am"        -> every day at that time
//   "weekdays 06:30"                     -> Mon-Fri at that time
//   "weekly Sunday 09:00" / "Sundays 9am"-> that weekday at that time
//   "hourly" / "every 30m" / "every 2h"  -> fixed interval
//   "on-demand" / "interactive" / "manual" -> no schedule

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_ABBR = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

function parseTime(s) {
  // "06:30", "7am", "7:05pm", "14:00"
  let m = s.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
  if (m) {
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const ap = m[3]?.toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return { hour: h, minute: min };
  }
  m = s.match(/\b(\d{1,2})\s*(am|pm)\b/i);
  if (m) {
    let h = parseInt(m[1], 10);
    const ap = m[2].toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return { hour: h, minute: 0 };
  }
  return null;
}

function parseWeekdays(s) {
  const lc = s.toLowerCase();
  if (/\bweekdays?\b/.test(lc)) return [1, 2, 3, 4, 5];
  if (/\bweekends?\b/.test(lc)) return [0, 6];
  const found = [];
  for (let i = 0; i < DAYS.length; i++) {
    if (lc.includes(DAYS[i])) found.push(i);
  }
  for (const [abbr, idx] of Object.entries(DAY_ABBR)) {
    if (new RegExp(`\\b${abbr}\\b`).test(lc) && !found.includes(idx)) found.push(idx);
  }
  return found.sort((a, b) => a - b);
}

export function parseCadence(phrase) {
  const s = (phrase || '').trim();
  const lc = s.toLowerCase();

  if (!s || /\b(on-demand|on demand|manual|interactive)\b/.test(lc)) {
    return { kind: 'manual', label: s || 'on-demand' };
  }

  // interval: "hourly", "every 30m", "every 2h", "every 90 min"
  let m = lc.match(/every\s+(\d+)\s*(m|min|minute|minutes|h|hr|hour|hours)\b/);
  if (lc.includes('hourly')) return { kind: 'interval', intervalMs: 3600_000, label: s };
  if (m) {
    const n = parseInt(m[1], 10);
    const unit = m[2][0];
    const ms = unit === 'h' ? n * 3600_000 : n * 60_000;
    return { kind: 'interval', intervalMs: ms, label: s };
  }

  const time = parseTime(s) || { hour: 9, minute: 0 };
  const weekdays = parseWeekdays(s);

  if (/\bweekly\b/.test(lc) || (weekdays.length > 0 && weekdays.length < 5 && !/weekdays/.test(lc))) {
    const days = weekdays.length ? weekdays : [0];
    return { kind: 'weekly', weekdays: days, ...time, label: s };
  }
  if (/\bweekdays?\b/.test(lc)) {
    return { kind: 'weekdays', weekdays: [1, 2, 3, 4, 5], ...time, label: s };
  }
  // nightly / daily / bare time
  return { kind: 'daily', weekdays: [0, 1, 2, 3, 4, 5, 6], ...time, label: s };
}

// Next `n` fire times (Date objects) strictly after `now`.
export function nextRuns(model, n = 3, now = new Date()) {
  const out = [];
  if (model.kind === 'manual') return out;

  if (model.kind === 'interval') {
    let t = now.getTime() + model.intervalMs;
    for (let i = 0; i < n; i++) {
      out.push(new Date(t));
      t += model.intervalMs;
    }
    return out;
  }

  const days = model.weekdays || [0, 1, 2, 3, 4, 5, 6];
  const cursor = new Date(now);
  cursor.setSeconds(0, 0);
  for (let d = 0; d <= 366 && out.length < n; d++) {
    const day = new Date(cursor);
    day.setDate(cursor.getDate() + d);
    if (!days.includes(day.getDay())) continue;
    const fire = new Date(day);
    fire.setHours(model.hour, model.minute, 0, 0);
    if (fire.getTime() > now.getTime()) out.push(fire);
  }
  return out;
}

// Orbital period in ms for the Orrery: how long one "lap" of the cadence takes.
export function periodMs(model) {
  switch (model.kind) {
    case 'interval': return model.intervalMs;
    case 'daily': return 24 * 3600_000;
    case 'weekdays': return 24 * 3600_000; // fires most days -> short orbit
    case 'weekly': return 7 * 24 * 3600_000;
    default: return null; // manual: no orbit
  }
}

// launchd StartCalendarInterval (array of dicts) from a cadence model.
export function toCalendarInterval(model) {
  if (model.kind === 'interval' || model.kind === 'manual') return null;
  const days = model.kind === 'daily' ? [null] : model.weekdays;
  return days.map((wd) => {
    const dict = { Hour: model.hour, Minute: model.minute };
    if (wd != null) dict.Weekday = wd;
    return dict;
  });
}

export function describe(phrase) {
  const model = parseCadence(phrase);
  const next = nextRuns(model, 1);
  return { model, label: model.label, nextRun: next[0] ?? null };
}
