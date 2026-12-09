import { describe, expect, it } from 'vitest';

import { clockAfter, formatRaceTime, parseRaceTime } from './race-plan-format';

describe('formatRaceTime', () => {
  it('writes hours and minutes, beyond a day too', () => {
    expect(formatRaceTime(45_000)).toBe('12:30');
    expect(formatRaceTime(30 * 3600 + 5 * 60)).toBe('30:05');
    expect(formatRaceTime(59)).toBe('0:01');
  });

  it('marks a margin that is gone', () => {
    expect(formatRaceTime(-900)).toBe('-0:15');
  });
});

describe('parseRaceTime', () => {
  it('reads the usual ways of writing a time', () => {
    expect(parseRaceTime('12:30')).toBe(45_000);
    expect(parseRaceTime('12h30')).toBe(45_000);
    expect(parseRaceTime(' 30:05 ')).toBe(108_300);
    expect(parseRaceTime('8')).toBe(28_800);
    expect(parseRaceTime('8h')).toBe(28_800);
  });

  it('tells an empty field from a time it cannot read', () => {
    expect(parseRaceTime('  ')).toBeUndefined();
    expect(parseRaceTime('soon')).toBeNull();
    expect(parseRaceTime('12:75')).toBeNull();
  });
});

describe('clockAfter', () => {
  const start = new Date(2026, 5, 20, 6, 0);

  it('gives the time of day, and the days gone by', () => {
    expect(clockAfter(start, 2.5 * 3600, 'en-GB')).toBe('08:30');
    expect(clockAfter(start, 24.75 * 3600, 'en-GB')).toBe('06:45 +1');
    expect(clockAfter(start, 18 * 3600, 'en-GB')).toBe('00:00 +1');
  });
});
