import { StatisticsRecoveryDto } from '@openathlete/shared';

type Day = StatisticsRecoveryDto['days'][number];

const WINDOW = 7;
/** Fewer nights a week and the average reads the night, not the trend */
const MIN_NIGHTS = 3;

const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);
const DAY_MS = 24 * 3600 * 1000;

export interface RecoveryPoint {
  date: string;
  /** Rolling 7-day mean of ln rMSSD */
  hrv: number | null;
  restingHeartrate: number | null;
  sleepHours: number | null;
}

/**
 * Readings of a single night say little: HRV is read as a rolling 7-day mean
 * of its logarithm (Plews 2013), against nothing but itself.
 */
export function recoveryTrend(days: Day[], from: string): RecoveryPoint[] {
  return days
    .filter(({ date }) => date >= from)
    .map(({ date, restingHeartrate, sleepHours }) => {
      const nights = days
        .filter((day) => {
          const age = (utc(date) - utc(day.date)) / DAY_MS;
          return age >= 0 && age < WINDOW && day.hrv !== null && day.hrv > 0;
        })
        .map((day) => Math.log(day.hrv!));
      return {
        date,
        hrv:
          nights.length >= MIN_NIGHTS
            ? nights.reduce((sum, value) => sum + value, 0) / nights.length
            : null,
        restingHeartrate,
        sleepHours,
      };
    });
}

/**
 * The mean of the last 7 days of a series against the mean of the days
 * before, for a sentence a reader can check on the chart. Null with fewer
 * than 3 values in the week or 7 before: a night or two is not a level.
 */
export function recentAgainstBefore(
  points: RecoveryPoint[],
  value: (point: RecoveryPoint) => number | null,
): { recent: number; before: number } | null {
  const mean = (rows: RecoveryPoint[]) => {
    const values = rows.map(value).filter((v): v is number => v !== null);
    return {
      count: values.length,
      mean: values.reduce((a, b) => a + b, 0) / values.length,
    };
  };
  const recent = mean(points.slice(-WINDOW));
  const before = mean(points.slice(0, -WINDOW));
  if (recent.count < MIN_NIGHTS || before.count < WINDOW) return null;
  return { recent: recent.mean, before: before.mean };
}
