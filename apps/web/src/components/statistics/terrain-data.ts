import { StatisticsTerrainDto } from '@openathlete/shared';

export interface DescentWeek {
  /** First day of the week, YYYY-MM-DD */
  week: string;
  /** Metres descended on steep ground */
  steep: number;
  /** Metres descended on gentler ground */
  gentle: number;
}

const WEEK_MS = 7 * 86_400_000;
const day = (date: string) => Date.parse(`${date}T00:00:00Z`);

/**
 * The weeks of the period, those without a descent included: a week off
 * shows as a gap in the load on the legs, not as a shorter chart.
 */
export function descentWeeks(
  weeks: StatisticsTerrainDto['weeks'],
): DescentWeek[] {
  if (!weeks.length) return [];
  const known = new Map(weeks.map((row) => [row.week, row]));
  const rows: DescentWeek[] = [];
  const last = day(weeks[weeks.length - 1].week);
  for (let at = day(weeks[0].week); at <= last; at += WEEK_MS) {
    const week = new Date(at).toISOString().slice(0, 10);
    const row = known.get(week);
    rows.push({
      week,
      steep: row?.steep ?? 0,
      gentle: row ? Math.max(0, row.descended - row.steep) : 0,
    });
  }
  return rows;
}

/** The weeks the reading line looks back over */
export const DESCENT_READ_WEEKS = 4;

/** Mean descent a week over the last weeks, and its steep share in percent */
export function recentDescent(
  rows: DescentWeek[],
): { perWeek: number; steepShare: number } | null {
  if (rows.length < DESCENT_READ_WEEKS) return null;
  const recent = rows.slice(-DESCENT_READ_WEEKS);
  const steep = recent.reduce((sum, row) => sum + row.steep, 0);
  const total = steep + recent.reduce((sum, row) => sum + row.gentle, 0);
  if (!(total > 0)) return null;
  return {
    perWeek: total / DESCENT_READ_WEEKS,
    steepShare: Math.round((steep / total) * 100),
  };
}
