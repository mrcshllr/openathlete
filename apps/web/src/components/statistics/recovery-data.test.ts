import { describe, expect, it } from 'vitest';

import { recentAgainstBefore, recoveryTrend } from './recovery-data';

const day = (date: string, hrv: number | null) => ({
  date,
  hrv,
  restingHeartrate: 50,
  sleepHours: 7.5,
});

describe('recoveryTrend', () => {
  it('averages the logarithm over the last seven days', () => {
    const points = recoveryTrend(
      [day('2026-03-01', 50), day('2026-03-02', 60), day('2026-03-03', 70)],
      '2026-03-03',
    );
    expect(points).toHaveLength(1);
    expect(points[0].hrv).toBeCloseTo(
      (Math.log(50) + Math.log(60) + Math.log(70)) / 3,
      5,
    );
  });

  it('wants three nights in the week', () => {
    const [point] = recoveryTrend(
      [day('2026-03-02', 60), day('2026-03-03', 70)],
      '2026-03-03',
    );
    expect(point.hrv).toBeNull();
  });

  it('forgets nights older than a week', () => {
    const [point] = recoveryTrend(
      [
        day('2026-02-20', 10),
        day('2026-03-01', 50),
        day('2026-03-02', 50),
        day('2026-03-03', 50),
      ],
      '2026-03-03',
    );
    expect(point.hrv).toBeCloseTo(Math.log(50), 5);
  });

  it('keeps other figures on a night without HRV', () => {
    const [point] = recoveryTrend([day('2026-03-03', null)], '2026-03-03');
    expect(point).toMatchObject({ hrv: null, restingHeartrate: 50 });
  });
});

describe('recentAgainstBefore', () => {
  const point = (day: number, restingHeartrate: number | null) => ({
    date: `2026-11-${String(day).padStart(2, '0')}`,
    hrv: null,
    restingHeartrate,
    sleepHours: null,
  });
  const resting = (p: { restingHeartrate: number | null }) =>
    p.restingHeartrate;

  it('sets the mean of the last week against the days before', () => {
    const points = [
      ...Array.from({ length: 14 }, (_, i) => point(i + 1, 44)),
      ...Array.from({ length: 7 }, (_, i) => point(i + 15, i < 4 ? 47 : null)),
    ];
    expect(recentAgainstBefore(points, resting)).toEqual({
      recent: 47,
      before: 44,
    });
  });

  it('says nothing from a night or two, or without days before', () => {
    const fewRecent = [
      ...Array.from({ length: 14 }, (_, i) => point(i + 1, 44)),
      ...Array.from({ length: 7 }, (_, i) => point(i + 15, i < 2 ? 47 : null)),
    ];
    expect(recentAgainstBefore(fewRecent, resting)).toBeNull();
    const short = Array.from({ length: 10 }, (_, i) => point(i + 1, 44));
    expect(recentAgainstBefore(short, resting)).toBeNull();
  });
});
