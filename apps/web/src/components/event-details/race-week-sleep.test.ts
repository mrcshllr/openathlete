import { describe, expect, it } from 'vitest';

import { daysUntil, formatSleepHours, raceWeekSleep } from './race-week-sleep';

const today = new Date(2026, 5, 20, 9, 30);
/** A night that ended so many days ago, as the API sends it */
const night = (daysAgo: number, value: number) => ({
  date: new Date(Date.UTC(2026, 5, 20 - daysAgo)).toISOString(),
  value,
});

describe('raceWeekSleep', () => {
  it('compares the last seven nights with the four weeks before', () => {
    const nights = [
      ...Array.from({ length: 7 }, (_, back) => night(back, 8)),
      ...Array.from({ length: 28 }, (_, back) => night(back + 7, 7)),
      // Older than five weeks: out of both
      night(40, 3),
    ];
    expect(raceWeekSleep(nights, today)).toEqual({ recent: 8, usual: 7 });
  });

  it('keeps the longest sleep of a day with several sources', () => {
    const nights = [
      ...Array.from({ length: 7 }, (_, back) => night(back, 8)),
      night(0, 1.5),
      ...Array.from({ length: 28 }, (_, back) => night(back + 7, 7)),
    ];
    expect(raceWeekSleep(nights, today)?.recent).toBe(8);
  });

  it('says nothing with too few nights on either side', () => {
    const usual = Array.from({ length: 28 }, (_, back) => night(back + 7, 7));
    expect(
      raceWeekSleep([night(0, 8), night(1, 8), ...usual], today),
    ).toBeNull();
    const recent = Array.from({ length: 7 }, (_, back) => night(back, 8));
    expect(raceWeekSleep([...recent, ...usual.slice(0, 10)], today)).toBeNull();
  });
});

describe('daysUntil', () => {
  it('counts calendar days, whatever the hour', () => {
    expect(daysUntil(new Date(2026, 5, 27, 6, 0), today)).toBe(7);
    expect(daysUntil(new Date(2026, 5, 20, 23, 0), today)).toBe(0);
    expect(daysUntil(new Date(2026, 5, 19, 23, 0), today)).toBe(-1);
  });
});

describe('formatSleepHours', () => {
  it('writes hours and minutes', () => {
    expect(formatSleepHours(7 + 20 / 60)).toBe('7h20');
    expect(formatSleepHours(8)).toBe('8h00');
  });
});
