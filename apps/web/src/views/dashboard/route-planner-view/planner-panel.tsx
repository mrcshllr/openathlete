import { SimpleElevationChart } from '@/components/charts/simple-elevation-chart';
import { Button } from '@/components/ui/button';
import { ChoiceChip } from '@/components/ui/choice-chip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useUnits } from '@/hooks/use-units';
import { m } from '@/paraglide/messages';
import { cn } from '@/utils/shadcn';
import { Trash2 } from 'lucide-react';
import { useMemo } from 'react';

import {
  CourseLine,
  MAX_ROUTE_PLAN_POINTS,
  RoutePlanProfile,
  routePlanProfileSchema,
} from '@openathlete/shared';

import { Plan, PlanPoint } from './plan';

const PROFILE_LABELS: Record<RoutePlanProfile, () => string> = {
  HIKING: m.route_planner_profile_hiking,
  MTB: m.route_planner_profile_mtb,
  BIKE: m.route_planner_profile_bike,
  ROAD: m.route_planner_profile_road,
};
/** The profile is drawn from at most this many samples */
const CHART_POINTS = 300;

/** Name, kind of ways, length and climb of the plan, and its points */
export function PlannerPanel({
  plan,
  course,
  metres,
  selected,
  onSelect,
  onWrite,
  onProfile,
  onPoint,
  onStraight,
  onRemove,
}: {
  plan: Plan;
  /** Null until there is a line */
  course: CourseLine | null;
  /** Metres from the start to each point, as far as its way is known */
  metres: (number | undefined)[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onWrite: (change: Partial<Plan>) => void;
  onProfile: (profile: RoutePlanProfile) => void;
  onPoint: (id: string, change: Partial<PlanPoint>) => void;
  onStraight: (id: string, straight: boolean) => void;
  onRemove: (id: string) => void;
}) {
  const units = useUnits();
  const chart = useMemo(() => {
    if (!course) return null;
    const { distance, altitude } = course.profile;
    const step = Math.max(1, Math.ceil(distance.length / CHART_POINTS));
    const some = (values: number[]) =>
      values.filter((_, index) => index % step === 0);
    return { distance: some(distance), altitude: some(altitude) };
  }, [course]);
  const climb = (value: number) =>
    `${Math.round(units.elevation(value)).toLocaleString()} ${units.elevationLabel}`;

  return (
    <div className="space-y-5 p-4">
      <dl
        className="grid grid-cols-3 gap-2 text-center"
        data-route-plan-numbers
      >
        {[
          [
            m.distance(),
            course &&
              `${units.formatDist(course.distance)} ${units.distanceLabel}`,
          ],
          ['D+', course && climb(course.climb)],
          ['D-', course && climb(course.descent)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-md bg-muted/50 p-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-semibold tabular-nums">{value ?? '–'}</dd>
          </div>
        ))}
      </dl>
      {chart && (
        <SimpleElevationChart
          altitudeStream={chart.altitude}
          distanceStream={chart.distance}
        />
      )}
      <div className="space-y-1.5">
        <Label htmlFor="route-plan-name">{m.name()}</Label>
        <Input
          id="route-plan-name"
          value={plan.name}
          maxLength={100}
          placeholder={m.route_planner_new_name()}
          onChange={(event) => onWrite({ name: event.target.value })}
        />
      </div>
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={m.route_planner_profile()}
      >
        {routePlanProfileSchema.options.map((profile) => (
          <ChoiceChip
            key={profile}
            label={PROFILE_LABELS[profile]()}
            selected={plan.profile === profile}
            onToggle={() => onProfile(profile)}
          />
        ))}
      </div>
      {plan.points.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {m.route_planner_hint()}
        </p>
      ) : (
        <ol className="divide-y rounded-md border">
          {plan.points.map((point, index) => (
            <PointRow
              key={point.id}
              point={point}
              index={index}
              last={index === plan.points.length - 1}
              distance={metres[index]}
              open={point.id === selected}
              onToggle={() => onSelect(point.id === selected ? null : point.id)}
              onChange={(change) => onPoint(point.id, change)}
              onStraight={(straight) => onStraight(point.id, straight)}
              onRemove={() => onRemove(point.id)}
            />
          ))}
        </ol>
      )}
      {plan.points.length >= MAX_ROUTE_PLAN_POINTS && (
        <p className="text-sm text-muted-foreground">
          {m.route_planner_full({ count: MAX_ROUTE_PLAN_POINTS })}
        </p>
      )}
    </div>
  );
}

function PointRow({
  point,
  index,
  last,
  distance,
  open,
  onToggle,
  onChange,
  onStraight,
  onRemove,
}: {
  point: PlanPoint;
  index: number;
  last: boolean;
  distance: number | undefined;
  open: boolean;
  onToggle: () => void;
  onChange: (change: Partial<PlanPoint>) => void;
  onStraight: (straight: boolean) => void;
  onRemove: () => void;
}) {
  const units = useUnits();
  const field = `route-plan-point-${point.id}`;
  return (
    <li data-route-plan-point>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm"
      >
        <span className="w-6 shrink-0 text-muted-foreground tabular-nums">
          {index + 1}
        </span>
        <span
          className={cn(
            'min-w-0 flex-1 truncate',
            !point.name && 'text-muted-foreground',
          )}
        >
          {point.name ||
            (index === 0
              ? m.route_planner_start()
              : last
                ? m.route_planner_end()
                : m.route_planner_point({ number: index + 1 }))}
        </span>
        {distance !== undefined && (
          <span className="shrink-0 text-muted-foreground tabular-nums">
            {units.formatDist(distance)} {units.distanceLabel}
          </span>
        )}
      </button>
      {open && (
        <div className="space-y-3 px-3 pb-3">
          {index > 0 && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor={`${field}-name`}>
                  {m.race_plan_waypoint_name()}
                </Label>
                <Input
                  id={`${field}-name`}
                  value={point.name}
                  maxLength={60}
                  onChange={(event) => onChange({ name: event.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  {last
                    ? m.route_planner_name_hint_end()
                    : m.route_planner_name_hint()}
                </p>
              </div>
              {point.name.trim() && (
                <SwitchRow
                  id={`${field}-lap`}
                  label={m.route_planner_lap()}
                  checked={point.lap}
                  onChange={(lap) => onChange({ lap })}
                />
              )}
              <SwitchRow
                id={`${field}-straight`}
                label={m.route_planner_straight()}
                checked={point.straight}
                onChange={onStraight}
              />
            </>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive max-md:min-h-11"
            onClick={onRemove}
          >
            <Trash2 className="size-4" />
            {m.route_planner_remove_point()}
          </Button>
        </div>
      )}
    </li>
  );
}

function SwitchRow({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
