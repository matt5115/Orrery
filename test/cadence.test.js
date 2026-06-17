import { describe, it, expect } from 'vitest';
import { parseCadence, nextRuns, toCalendarInterval, periodMs } from '../server/lib/cadence.js';

// A fixed Wednesday 2026-06-10 05:00 local for determinism.
const NOW = new Date(2026, 5, 10, 5, 0, 0);

describe('parseCadence', () => {
  it('weekdays HH:MM', () => {
    const m = parseCadence('weekdays 06:00');
    expect(m.kind).toBe('weekdays');
    expect(m.hour).toBe(6);
    expect(m.minute).toBe(0);
    expect(m.weekdays).toEqual([1, 2, 3, 4, 5]);
  });
  it('nightly HH:MM', () => {
    const m = parseCadence('nightly 02:00');
    expect(m.kind).toBe('daily');
    expect(m.hour).toBe(2);
  });
  it('weekly Sunday', () => {
    const m = parseCadence('weekly Sunday 09:00');
    expect(m.kind).toBe('weekly');
    expect(m.weekdays).toEqual([0]);
    expect(m.hour).toBe(9);
  });
  it('interval', () => {
    expect(parseCadence('every 30m').intervalMs).toBe(1800_000);
    expect(parseCadence('hourly').intervalMs).toBe(3600_000);
  });
  it('manual / on-demand', () => {
    expect(parseCadence('on-demand').kind).toBe('manual');
    expect(parseCadence('').kind).toBe('manual');
  });
});

describe('nextRuns', () => {
  it('weekdays 06:00 from Wed 05:00 -> today 06:00 then Thu, Fri', () => {
    const runs = nextRuns(parseCadence('weekdays 06:00'), 3, NOW);
    expect(runs).toHaveLength(3);
    expect(runs[0].getHours()).toBe(6);
    expect(runs[0].getDate()).toBe(10); // same Wednesday, 06:00 > 05:00
    expect(runs[1].getDate()).toBe(11);
    expect(runs[2].getDate()).toBe(12);
  });
  it('weekly Sunday from Wednesday -> the coming Sunday', () => {
    const runs = nextRuns(parseCadence('weekly Sunday 09:00'), 1, NOW);
    expect(runs[0].getDay()).toBe(0);
    expect(runs[0].getDate()).toBe(14); // Sun Jun 14 2026
  });
  it('skips a past time today', () => {
    const runs = nextRuns(parseCadence('nightly 02:00'), 1, NOW); // 02:00 < 05:00
    expect(runs[0].getDate()).toBe(11); // tomorrow
  });
  it('manual yields nothing', () => {
    expect(nextRuns(parseCadence('on-demand'), 3, NOW)).toEqual([]);
  });
});

describe('toCalendarInterval', () => {
  it('weekdays -> 5 dicts with Weekday', () => {
    const cal = toCalendarInterval(parseCadence('weekdays 06:30'));
    expect(cal).toHaveLength(5);
    expect(cal[0]).toEqual({ Weekday: 1, Hour: 6, Minute: 30 });
  });
  it('daily -> single dict no Weekday', () => {
    const cal = toCalendarInterval(parseCadence('nightly 02:00'));
    expect(cal).toHaveLength(1);
    expect(cal[0]).toEqual({ Hour: 2, Minute: 0 });
  });
});

describe('periodMs', () => {
  it('weekly is 7x daily', () => {
    expect(periodMs(parseCadence('weekly Sunday 09:00'))).toBe(7 * periodMs(parseCadence('nightly 02:00')));
  });
});
