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
 * How the figures are read. Studies carry the reading of one of them over
 * time, pace per heartbeat: an index of heart rate and speed from every
 * continuous run followed the change in peak treadmill speed over 28 weeks
 * (Vesterinen et al. 2014, r = 0.43 to 0.61), and a change counts once it
 * stands out of the error of the measure (Buchheit 2014). Running power on
 * hilly ground differs between devices (Berzosa et al. 2024) and decoupling
 * was studied on long, even efforts (Smyth et al. 2022), with heat and
 * fluid loss moving it (Hunter & Muniz-Pumares 2025): those are shown, not
 * read as progress.
 *
 * Measured on 819 runs of one trail runner over five years, 318 of them
 * steady, over every window of 3 to 12 months:
 *   - where the latest runs stand: the median of the last 8 steady runs
 *     against the range 8 in 10 of the earlier ones lie in. Outside it in
 *     3 to 19 % of the windows (pace per heartbeat), and in 1 to 3.5 % once
 *     the runs are shuffled. Against the middle half instead: 13 to 21 %
 *     of the shuffled windows, too many;
 *   - against the same period a year before, which takes the season out:
 *     a difference of 2.5 standard errors is called in 2 to 6 % of the
 *     windows and in 1.4 to 1.9 % of the shuffled ones, and tells 9 to
 *     18 % apart. The trend line within a period needed 17 to 42 %.
 *
 * Sources:
 *   Vesterinen V et al. Heart rate-running speed index may be an efficient
 *   method of monitoring endurance training adaptation. J Strength Cond Res
 *   2014;28(4):902-908. https://doi.org/10.1519/JSC.0000000000000349
 *   Buchheit M. Monitoring training status with HR measures: do all roads
 *   lead to Rome? Front Physiol 2014;5:73.
 *   https://doi.org/10.3389/fphys.2014.00073
 *   Smyth B et al. Decoupling of internal and external workload during a
 *   marathon. Sports Med 2022;52(9):2283-2295.
 *   https://doi.org/10.1007/s40279-022-01680-5
 *   Berzosa C et al. Assessing trail running biomechanics. Sensors
 *   2024;24(11):3570. https://doi.org/10.3390/s24113570
 */

/** The latest steady runs, read against the ones before */
export const STATUS_RECENT_RUNS = 8;
/** Fewer earlier runs do not make a range */
const STATUS_MIN_EARLIER = 16;
/** A comparison of two periods needs this many steady runs in each */
export const YEAR_MIN_RUNS = 8;
const YEAR_MIN_T = 2.5;

const steadyValues = (points: EfficiencyPoint[]) =>
  points.flatMap((point) => (point.value === null ? [] : [point.value]));

/** A quantile of sorted values, between two of them where it falls there */
function quantile(sorted: number[], share: number) {
  const at = (sorted.length - 1) * share;
  const low = Math.floor(at);
  const high = Math.ceil(at);
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
}

export interface EfficiencyStatus {
  state: 'BELOW' | 'WITHIN' | 'ABOVE';
  /** Median of the latest steady runs */
  value: number;
  /** The range 8 in 10 of the earlier steady runs lie in */
  low: number;
  high: number;
}

/** Where the latest steady runs stand in the athlete's own usual range */
export function efficiencyStatus(
  points: EfficiencyPoint[],
): EfficiencyStatus | null {
  const values = steadyValues(points);
  if (values.length < STATUS_RECENT_RUNS + STATUS_MIN_EARLIER) return null;
  const earlier = values.slice(0, -STATUS_RECENT_RUNS).sort((a, b) => a - b);
  const recent = values.slice(-STATUS_RECENT_RUNS).sort((a, b) => a - b);
  const value = quantile(recent, 0.5);
  const low = quantile(earlier, 0.1);
  const high = quantile(earlier, 0.9);
  return {
    state: value < low ? 'BELOW' : value > high ? 'ABOVE' : 'WITHIN',
    value,
    low,
    high,
  };
}

export interface YearChange {
  status: 'UP' | 'DOWN' | 'SAME' | 'OPEN';
  /** Steady runs in the period and in the same one a year before */
  runs: [number, number];
  /** Their means; zero while open */
  now: number;
  before: number;
  /** The least difference that could be told apart, in the figure's unit */
  detectable: number;
}

/**
 * The steady runs of a period against those of the same period a year
 * before: a difference is called once it stands out of the spread of both.
 */
export function yearChange(
  points: EfficiencyPoint[],
  yearBefore: EfficiencyPoint[],
): YearChange {
  const a = steadyValues(points);
  const b = steadyValues(yearBefore);
  const runs: [number, number] = [a.length, b.length];
  if (a.length < YEAR_MIN_RUNS || b.length < YEAR_MIN_RUNS) {
    return { status: 'OPEN', runs, now: 0, before: 0, detectable: 0 };
  }
  const mean = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = (values: number[], around: number) =>
    values.reduce((sum, value) => sum + (value - around) ** 2, 0) /
    (values.length - 1);
  const now = mean(a);
  const before = mean(b);
  const detectable =
    YEAR_MIN_T *
    Math.sqrt(variance(a, now) / a.length + variance(b, before) / b.length);
  const difference = now - before;
  return {
    status:
      difference === 0 || Math.abs(difference) < detectable
        ? 'SAME'
        : difference > 0
          ? 'UP'
          : 'DOWN',
    runs,
    now,
    before,
    detectable,
  };
}
