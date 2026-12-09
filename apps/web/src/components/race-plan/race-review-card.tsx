import { useRaceReviewQuery } from '@/api/race-course';
import { useFeature } from '@/hooks/use-feature';
import { useUnits } from '@/hooks/use-units';
import { m } from '@/paraglide/messages';

import { Feature, RaceReviewDto } from '@openathlete/shared';

import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { formatRaceTime } from './race-plan-format';

type Third = RaceReviewDto['thirds'][number];

const GROUNDS: { key: keyof Third; label: () => string }[] = [
  { key: 'speed', label: m.race_review_all },
  { key: 'up', label: m.race_review_up },
  { key: 'flat', label: m.race_review_flat },
  { key: 'down', label: m.race_review_down },
];

/**
 * A race looked back on, once an activity is linked to it: the pace of each
 * third on each kind of ground, and each waypoint against the plan. Figures,
 * without a verdict.
 */
export function RaceReviewCard(props: { eventId: number; activityId: number }) {
  // Part of the race plan: nothing is asked of the API without it
  const { available } = useFeature(Feature.RACE_PLAN);
  return available ? <ReviewCard {...props} /> : null;
}

function ReviewCard({
  eventId,
  activityId,
}: {
  eventId: number;
  activityId: number;
}) {
  const units = useUnits();
  const { data: review } = useRaceReviewQuery(eventId, activityId);
  if (!review) return null;
  // Minutes and seconds per kilometre or mile
  const pace = (speed: number | null) => {
    if (!speed) return '';
    const seconds = Math.round((1000 / speed) * units.paceFactor);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  };
  const shown = GROUNDS.filter(({ key }) =>
    review.thirds.some((third) => third[key] !== null),
  );
  return (
    <Card data-race-review>
      <CardHeader>
        <CardTitle>{m.race_review_title()}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {review.fade !== null && (
          <p className="text-sm">
            {review.fade < 0
              ? m.race_review_fade({ percent: Math.round(-review.fade) })
              : m.race_review_held({ percent: Math.round(review.fade) })}
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-normal">
                  {m.race_review_pace()} ({units.perDistanceLabel})
                </th>
                <th className="py-1 text-right font-normal">
                  {m.race_review_first()}
                </th>
                <th className="py-1 text-right font-normal">
                  {m.race_review_middle()}
                </th>
                <th className="py-1 text-right font-normal">
                  {m.race_review_last()}
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ key, label }) => (
                <tr key={key} className="border-t">
                  <td className="py-1">{label()}</td>
                  {review.thirds.map((third, index) => (
                    // The three thirds never change place
                    <td key={index} className="py-1 text-right">
                      {pace(third[key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {review.legs && (
          <div className="overflow-x-auto" data-race-review-plan>
            <table className="w-full text-sm tabular-nums">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1 text-left font-normal">
                    {m.race_plan_waypoints()}
                  </th>
                  <th className="py-1 text-right font-normal">
                    {m.race_review_planned()}
                  </th>
                  <th className="py-1 text-right font-normal">
                    {m.race_review_actual()}
                  </th>
                  <th className="py-1 text-right font-normal">
                    {m.race_review_delta()}
                  </th>
                </tr>
              </thead>
              <tbody>
                {review.legs.map((leg) => (
                  <tr key={`${leg.name}-${leg.distance}`} className="border-t">
                    <td className="py-1">{leg.name || m.race_plan_finish()}</td>
                    <td className="py-1 text-right">
                      {formatRaceTime(leg.planned)}
                    </td>
                    <td className="py-1 text-right">
                      {formatRaceTime(leg.actual)}
                    </td>
                    <td className="py-1 text-right">
                      {leg.delta > 0 ? '+' : ''}
                      {formatRaceTime(leg.delta)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{m.race_review_hint()}</p>
      </CardContent>
    </Card>
  );
}
