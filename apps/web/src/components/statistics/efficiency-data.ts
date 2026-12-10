import {
  SPORT_TYPE,
  SportGroup,
  StatisticsEfficiencyDto,
  runEfficiencySports,
} from '@openathlete/shared';

/**
 * Whether the athlete has runs under this filter: the efficiency figures are
 * a runner's, and the card stays out of a view on rides or on skiing.
 */
export function hasEfficiencyRuns(
  sports: readonly SPORT_TYPE[],
  sport?: SPORT_TYPE | null,
  group?: SportGroup | null,
) {
  const runs = runEfficiencySports(sport ?? undefined, group ?? undefined);
  return sports.some((value) => runs.includes(value));
}

export type EfficiencyKind =
  'factor' | 'powerFactor' | 'effectiveness' | 'decoupling';

/** Steady runs in the average line */
export const EFFICIENCY_WINDOW = 28;

export interface EfficiencyPoint {
  eventId: number;
  name: string;
  /** Milliseconds, for a time axis */
  x: number;
  /** The run's figure, when it was steady: those make the average and trend */
  value: number | null;
  /** The figure of a run that was not steady, drawn apart */
  other: number | null;
  /** Average of the steady runs up to this one, at most EFFICIENCY_WINDOW */
  average: number | null;
  /** Least-squares line over the steady runs */
  trend: number | null;
}

/**
 * The runs that have this figure. Efficiency rises with intensity on its own
 * (Coggan), so only steady, aerobic runs make the moving average and the
 * trend; the others are shown, apart.
 */
export function efficiencyPoints(
  data: StatisticsEfficiencyDto,
  kind: EfficiencyKind,
): EfficiencyPoint[] {
  const runs = data.runs
    .filter((run) => Number.isFinite(run[kind]))
    .map((run) => ({
      eventId: run.eventId,
      name: run.name,
      x: new Date(run.date).getTime(),
      figure: run[kind] as number,
      steady: run.steady,
    }));
  const steady = runs.filter((run) => run.steady);

  const n = steady.length;
  const meanX = n ? steady.reduce((sum, run) => sum + run.x, 0) / n : 0;
  const meanY = n ? steady.reduce((sum, run) => sum + run.figure, 0) / n : 0;
  const sxx = steady.reduce((sum, run) => sum + (run.x - meanX) ** 2, 0);
  const sxy = steady.reduce(
    (sum, run) => sum + (run.x - meanX) * (run.figure - meanY),
    0,
  );
  const slope = sxx > 0 ? sxy / sxx : 0;

  const before: number[] = [];
  return runs.map((run) => {
    if (run.steady) before.push(run.figure);
    const window = before.slice(-EFFICIENCY_WINDOW);
    return {
      eventId: run.eventId,
      name: run.name,
      x: run.x,
      value: run.steady ? run.figure : null,
      other: run.steady ? null : run.figure,
      average: window.length
        ? window.reduce((sum, value) => sum + value, 0) / window.length
        : null,
      trend: n >= 2 ? meanY + slope * (run.x - meanX) : null,
    };
  });
}

/**
 * What the trend of a period is read as. Measured on 113 weeks of one
 * athlete's steady runs, over every window of 6 weeks to a year:
 *   - a change of 1 % or more, the reading without a threshold, is there in
 *     92 to 100 % of the windows, and in 89 to 99 % of them once the runs
 *     are shuffled over the dates: it says nothing;
 *   - a slope of 2.5 standard errors or more is called in 0 to 25 % of the
 *     windows, and in 1 to 6 % of the shuffled ones, the false alarms;
 *     adjacent windows never went from better to worse.
 * The spread between steady runs is wide (14 to 32 % of the mean on that
 * athlete, 22 points of decoupling), so most periods read as no clear
 * change: that is what the data allows.
 */
export const TREND_MIN_RUNS = 8;
/** A trend over less than four weeks is the order of a few runs */
const TREND_MIN_DAYS = 28;
const TREND_MIN_T = 2.5;
const DAY_MS = 24 * 60 * 60 * 1000;

export type TrendStatus = 'UP' | 'DOWN' | 'SAME' | 'OPEN';

export interface TrendRead {
  status: TrendStatus;
  /** Steady runs the trend rests on */
  runs: number;
  /** The trend line at the first steady run and at the last */
  from: number;
  to: number;
  /** The least the line had to move to be called, in the figure's unit */
  detectable: number;
}

/** The trend of the steady runs, called only beyond their own spread */
export function trendRead(points: EfficiencyPoint[]): TrendRead | null {
  const steady = points.filter(
    (point): point is EfficiencyPoint & { value: number; trend: number } =>
      point.value !== null && point.trend !== null,
  );
  const n = steady.length;
  if (n < 2) return null;
  const from = steady[0].trend;
  const to = steady[n - 1].trend;
  const span = steady[n - 1].x - steady[0].x;
  const open = { status: 'OPEN' as const, runs: n, from, to, detectable: 0 };
  if (n < TREND_MIN_RUNS || span < TREND_MIN_DAYS * DAY_MS) return open;
  const meanX = steady.reduce((sum, point) => sum + point.x, 0) / n;
  const sxx = steady.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  const residuals = steady.reduce(
    (sum, point) => sum + (point.value - point.trend) ** 2,
    0,
  );
  if (!(sxx > 0)) return open;
  // Standard error of the slope, over the span: that of the change
  const error = Math.sqrt(residuals / (n - 2) / sxx) * span;
  const detectable = TREND_MIN_T * error;
  const change = to - from;
  return {
    status:
      Math.abs(change) < detectable || change === 0
        ? 'SAME'
        : change > 0
          ? 'UP'
          : 'DOWN',
    runs: n,
    from,
    to,
    detectable,
  };
}
