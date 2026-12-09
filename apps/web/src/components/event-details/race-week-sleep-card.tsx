import { useGetMetricHistoryQuery } from '@/api/metric';
import { m } from '@/paraglide/messages';
import { Moon } from 'lucide-react';

import {
  COMPETITION_PRIORITY,
  CompetitionEvent,
  METRIC_TYPE,
} from '@openathlete/shared';

import {
  RACE_WEEK_DAYS,
  RECENT_NIGHTS,
  daysUntil,
  formatSleepHours,
  raceWeekSleep,
} from './race-week-sleep';

/**
 * In the week before an A or B race: the sleep of the last nights against
 * the athlete's usual. Nothing without sleep data, and no verdict.
 */
export function RaceWeekSleepCard({ event }: { event: CompetitionEvent }) {
  const ahead = daysUntil(new Date(event.startDate), new Date());
  const shown =
    (event.priority === COMPETITION_PRIORITY.A ||
      event.priority === COMPETITION_PRIORITY.B) &&
    ahead >= 0 &&
    ahead <= RACE_WEEK_DAYS;
  // The sleep is read only for a race this close
  return shown ? <Sleep athleteId={event.athleteId ?? undefined} /> : null;
}

function Sleep({ athleteId }: { athleteId?: number }) {
  const { data } = useGetMetricHistoryQuery(
    METRIC_TYPE.SLEEP_DURATION,
    athleteId,
  );
  const sleep = data ? raceWeekSleep(data, new Date()) : null;
  if (!sleep) return null;
  return (
    <div
      className="flex items-start gap-3 rounded-xl border p-4 text-sm"
      data-race-week-sleep
    >
      <Moon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="space-y-1">
        <p className="font-medium">{m.race_week_sleep_title()}</p>
        <p>
          {m.race_week_sleep_read({
            recent: formatSleepHours(sleep.recent),
            nights: RECENT_NIGHTS,
            usual: formatSleepHours(sleep.usual),
          })}
        </p>
        <p className="text-xs text-muted-foreground">
          {m.race_week_sleep_hint()}
        </p>
      </div>
    </div>
  );
}
