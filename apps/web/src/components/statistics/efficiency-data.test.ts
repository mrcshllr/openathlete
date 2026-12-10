import { describe, expect, it } from 'vitest';

import {
  EFFICIENCY_WINDOW,
  STATUS_RECENT_RUNS,
  YEAR_MIN_RUNS,
  efficiencyPoints,
  efficiencyStatus,
  yearChange,
} from './efficiency-data';

const run = (
  day: number,
  values: Partial<Record<string, number | null | boolean>>,
) => ({
  eventId: day,
  name: `Run ${day}`,
  date: new Date(Date.UTC(2026, 0, day)),
  steady: true,
  factor: null,
  powerFactor: null,
  effectiveness: null,
  decoupling: null,
  ...values,
});
const data = (runs: ReturnType<typeof run>[]) => ({ runs, hasWeight: true });

describe('efficiencyPoints', () => {
  it('keeps the runs with the figure, with a straight trend', () => {
    const points = efficiencyPoints(
      data([
        run(1, { factor: 1.5 }),
        run(2, { powerFactor: 2.1 }),
        run(3, { factor: 1.7 }),
      ]),
      'factor',
    );
    expect(points.map((point) => point.eventId)).toEqual([1, 3]);
    expect(points[0].trend).toBeCloseTo(1.5, 9);
    expect(points[1].trend).toBeCloseTo(1.7, 9);
    expect(points[1].average).toBeCloseTo(1.6, 9);
  });

  it('leaves runs that were not steady out of the average and the trend', () => {
    const points = efficiencyPoints(
      data([
        run(1, { factor: 1.5 }),
        // Intervals read high on their own
        run(2, { factor: 2.4, steady: false }),
        run(3, { factor: 1.7 }),
      ]),
      'factor',
    );
    expect(points[1]).toMatchObject({ value: null, other: 2.4 });
    expect(points[1].average).toBeCloseTo(1.5, 9);
    expect(points[2].average).toBeCloseTo(1.6, 9);
    expect(points[1].trend).toBeCloseTo(1.6, 9);
  });

  it('averages the last 28 steady runs only', () => {
    const runs = Array.from({ length: 30 }, (_, i) =>
      run(i + 1, { powerFactor: i < 2 ? 10 : 2 }),
    );
    const points = efficiencyPoints(data(runs), 'powerFactor');
    expect(EFFICIENCY_WINDOW).toBe(28);
    expect(points[29].average).toBe(2);
    expect(points[27].average).toBeCloseTo((2 * 10 + 26 * 2) / 28, 9);
  });

  it('draws no trend from a single steady run', () => {
    const points = efficiencyPoints(
      data([
        run(1, { decoupling: 3 }),
        run(2, { decoupling: 8, steady: false }),
      ]),
      'decoupling',
    );
    expect(points.map((point) => point.trend)).toEqual([null, null]);
  });
});

/** Steady runs a day apart with these efficiency factors */
const runsOf = (factors: number[]) =>
  efficiencyPoints(
    data(factors.map((factor, index) => run(1 + index, { factor }))),
    'factor',
  );
/** Values spread evenly around a middle */
const around = (middle: number, spread: number, count: number) =>
  Array.from(
    { length: count },
    (_, index) => middle + spread * ((index % 5) - 2),
  );

describe('efficiencyStatus', () => {
  it('reads the latest runs within the range of the earlier ones', () => {
    const status = efficiencyStatus(runsOf(around(1.5, 0.05, 30)))!;
    expect(status.state).toBe('WITHIN');
    expect(status.low).toBeCloseTo(1.4, 9);
    expect(status.high).toBeCloseTo(1.6, 9);
    expect(status.value).toBeCloseTo(1.5, 1);
  });

  it('reads them above or below it when their median leaves it', () => {
    const earlier = around(1.5, 0.05, 20);
    const high = Array.from({ length: STATUS_RECENT_RUNS }, () => 1.75);
    expect(efficiencyStatus(runsOf([...earlier, ...high]))?.state).toBe(
      'ABOVE',
    );
    const low = Array.from({ length: STATUS_RECENT_RUNS }, () => 1.3);
    expect(efficiencyStatus(runsOf([...earlier, ...low]))?.state).toBe('BELOW');
    // A few high runs among the latest do not move the median out
    const mixed = [1.75, 1.75, 1.75, 1.5, 1.5, 1.5, 1.5, 1.5];
    expect(efficiencyStatus(runsOf([...earlier, ...mixed]))?.state).toBe(
      'WITHIN',
    );
  });

  it('needs enough earlier runs to make a range', () => {
    expect(efficiencyStatus(runsOf(around(1.5, 0.05, 20)))).toBeNull();
  });
});

describe('yearChange', () => {
  it('calls a difference that stands out of the spread of both periods', () => {
    const before = runsOf(around(1.5, 0.02, 12));
    const up = yearChange(runsOf(around(1.6, 0.02, 12)), before);
    expect(up).toMatchObject({ status: 'UP', runs: [12, 12] });
    expect(up.now - up.before).toBeCloseTo(0.1, 9);
    expect(yearChange(runsOf(around(1.4, 0.02, 12)), before).status).toBe(
      'DOWN',
    );
  });

  it('reads the same difference as no clear change when the runs differ more', () => {
    const change = yearChange(
      runsOf(around(1.6, 0.2, 12)),
      runsOf(around(1.5, 0.2, 12)),
    );
    expect(change.status).toBe('SAME');
    expect(change.detectable).toBeGreaterThan(0.1);
  });

  it('stays open while either period has too few steady runs', () => {
    const few = runsOf(around(1.5, 0.02, YEAR_MIN_RUNS - 1));
    const enough = runsOf(around(1.5, 0.02, 12));
    expect(yearChange(few, enough)).toMatchObject({
      status: 'OPEN',
      runs: [YEAR_MIN_RUNS - 1, 12],
    });
    expect(yearChange(enough, few).status).toBe('OPEN');
    expect(yearChange(enough, []).status).toBe('OPEN');
  });
});
