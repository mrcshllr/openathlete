import { describe, expect, it } from 'vitest';

import { descentWeeks, recentDescent } from './terrain-data';

describe('descentWeeks', () => {
  it('keeps a week without a descent, as zero', () => {
    const rows = descentWeeks([
      { week: '2026-03-02', descended: 900, steep: 300 },
      { week: '2026-03-23', descended: 400, steep: 0 },
    ]);
    expect(rows).toEqual([
      { week: '2026-03-02', steep: 300, gentle: 600 },
      { week: '2026-03-09', steep: 0, gentle: 0 },
      { week: '2026-03-16', steep: 0, gentle: 0 },
      { week: '2026-03-23', steep: 0, gentle: 400 },
    ]);
  });

  it('steps a week at a time across a change of clock', () => {
    // Weeks are calendar dates: the hour lost on 29 March shifts none
    const rows = descentWeeks([
      { week: '2026-03-23', descended: 100, steep: 0 },
      { week: '2026-04-06', descended: 100, steep: 0 },
    ]);
    expect(rows.map(({ week }) => week)).toEqual([
      '2026-03-23',
      '2026-03-30',
      '2026-04-06',
    ]);
  });

  it('has nothing to show without a descent', () => {
    expect(descentWeeks([])).toEqual([]);
  });
});

describe('recentDescent', () => {
  const rows = descentWeeks([
    { week: '2026-03-02', descended: 5000, steep: 5000 },
    { week: '2026-03-09', descended: 1000, steep: 200 },
    { week: '2026-03-16', descended: 1000, steep: 200 },
    { week: '2026-03-30', descended: 2000, steep: 600 },
  ]);

  it('averages the last four weeks, the empty one included', () => {
    // 9, 16, 23 (empty) and 30 March: 4000 m, 1000 of them steep
    expect(recentDescent(rows)).toEqual({ perWeek: 1000, steepShare: 25 });
  });

  it('waits for four weeks', () => {
    expect(recentDescent(rows.slice(0, 3))).toBeNull();
  });

  it('says nothing of weeks without a descent', () => {
    expect(
      recentDescent(rows.map((row) => ({ ...row, steep: 0, gentle: 0 }))),
    ).toBeNull();
  });
});
