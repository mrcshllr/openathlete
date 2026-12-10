import { describe, expect, it } from 'vitest';

import {
  EFFICIENCY_WINDOW,
  TREND_MIN_RUNS,
  efficiencyPoints,
  trendRead,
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

describe('trendRead', () => {
  /** A run every 5 days from a start, on a line plus a wobble */
  const series = (count: number, start: number, step: number, wobble = 0) =>
    efficiencyPoints(
      data(
        Array.from({ length: count }, (_, index) =>
          run(1 + index * 5, {
            factor: start + step * index + (index % 2 ? wobble : -wobble),
          }),
        ),
      ),
      'factor',
    );

  it('calls a rise or a fall that stands out of the spread of the runs', () => {
    expect(trendRead(series(10, 1.5, 0.02, 0.01))).toMatchObject({
      status: 'UP',
      runs: 10,
    });
    expect(trendRead(series(10, 1.7, -0.02, 0.01))?.status).toBe('DOWN');
  });

  it('reads the same move as no clear change when the runs differ more', () => {
    const read = trendRead(series(10, 1.5, 0.02, 0.2))!;
    expect(read.status).toBe('SAME');
    // The line still moved: by less than could be told apart
    expect(read.to - read.from).toBeGreaterThan(0.1);
    expect(read.detectable).toBeGreaterThan(read.to - read.from);
  });

  it('stays open on few runs or a short span', () => {
    expect(trendRead(series(TREND_MIN_RUNS - 1, 1.5, 0.05))?.status).toBe(
      'OPEN',
    );
    const days = efficiencyPoints(
      data(
        Array.from({ length: 12 }, (_, index) =>
          run(1 + index, { factor: 1.5 + 0.05 * index }),
        ),
      ),
      'factor',
    );
    expect(trendRead(days)?.status).toBe('OPEN');
    expect(trendRead(series(1, 1.5, 0))).toBeNull();
  });

  it('leaves runs that were not steady out', () => {
    const points = efficiencyPoints(
      data([
        ...Array.from({ length: 10 }, (_, index) =>
          run(1 + index * 5, { factor: 1.5 }),
        ),
        run(60, { factor: 3, steady: false }),
      ]),
      'factor',
    );
    expect(trendRead(points)).toMatchObject({ status: 'SAME', runs: 10 });
  });
});
