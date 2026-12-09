/**
 * Sleep in the days before a race, against the athlete's own usual: shown in
 * the week before an A or B race, with no verdict.
 *
 * Background: among 303 finishers of a mountain ultra-marathon, those who
 * had slept more in the nights before finished faster (Poussel et al. 2015,
 * https://doi.org/10.1080/15438627.2015.1040916). A survey: it shows a
 * link, not a cause. The windows and the nights asked for are our own.
 */

const DAY_MS = 86_400_000;
/** The nights read before the race */
export const RECENT_NIGHTS = 7;
/** The nights before those, the athlete's usual */
const USUAL_NIGHTS = 28;
/** Fewer nights than this say too little of a week, or of a month */
const MIN_RECENT = 4;
const MIN_USUAL = 14;
/** From this many days before the start the line shows */
export const RACE_WEEK_DAYS = 7;

/** A calendar day as YYYY-MM-DD, on the clock of this device */
const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Whole days from today to the start; negative once it is past */
export function daysUntil(start: Date, today: Date): number {
  const at = (date: Date) =>
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((at(start) - at(today)) / DAY_MS);
}

/**
 * Mean hours of sleep of the last nights and of the weeks before them. A
 * night counts for the day one wakes up, so today's is the last one. Several
 * sources on one day: the longest sleep, as for the daily values. Null with
 * too few nights on either side.
 */
export function raceWeekSleep(
  nights: { date: string | Date; value: number }[],
  today: Date,
): { recent: number; usual: number } | null {
  const byDay = new Map<string, number>();
  for (const { date, value } of nights) {
    // Metric dates are calendar days stored at midnight UTC
    const day = new Date(date).toISOString().slice(0, 10);
    if (value > 0) byDay.set(day, Math.max(byDay.get(day) ?? 0, value));
  }
  const noon = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
    12,
  );
  const window = (from: number, count: number) => {
    const values: number[] = [];
    for (let back = from; back < from + count; back++) {
      const value = byDay.get(
        localDay(new Date(noon.getTime() - back * DAY_MS)),
      );
      if (value !== undefined) values.push(value);
    }
    return values;
  };
  const mean = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const recent = window(0, RECENT_NIGHTS);
  const usual = window(RECENT_NIGHTS, USUAL_NIGHTS);
  if (recent.length < MIN_RECENT || usual.length < MIN_USUAL) return null;
  return { recent: mean(recent), usual: mean(usual) };
}

/** 7.33 hours as "7h20" */
export const formatSleepHours = (hours: number) => {
  const minutes = Math.round(hours * 60);
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`;
};
