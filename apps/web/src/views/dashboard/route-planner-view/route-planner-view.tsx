import {
  useRouteLegQueries,
  useRoutePlannerQuery,
  useRouteQuery,
  useSavePlannedRouteMutation,
} from '@/api/route';
import { ConfirmAction } from '@/components/confirm-action';
import { MapPicker } from '@/components/outdoor-map/map-picker';
import { mapSportOfPlan } from '@/components/outdoor-map/map-sport-of-plan';
import { outdoorMapsEnabled } from '@/components/outdoor-map/tile-maps';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/loader';
import { PageTitle } from '@/components/ui/page-title';
import { useAppBar } from '@/hooks/use-app-bar';
import { m } from '@/paraglide/messages';
import { routesPath } from '@/routes/paths';
import { cn } from '@/utils/shadcn';
import { isAxiosError } from 'axios';
import {
  Eraser,
  LocateFixed,
  type LucideIcon,
  Mountain,
  Repeat,
  Route,
  Spline,
  Undo2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import {
  MAX_COURSE_WAYPOINTS,
  MAX_ROUTE_LINE_POINTS,
  MAX_ROUTE_PLAN_POINTS,
  courseAlong,
  metresAlong,
  withAltitudes,
} from '@openathlete/shared';

import {
  EMPTY_PLAN,
  Plan,
  PlanPoint,
  closeLoop,
  joinLegs,
  outAndBack,
  planLegs,
  planOfRoute,
  planPoint,
  planToSave,
  readDraft,
  splitLeg,
  waypointNumbers,
  withoutPoint,
  writeDraft,
} from './plan';
import { DrawnLeg, PlannerBase, PlannerMap } from './planner-map';
import { PlannerPanel } from './planner-panel';
import { PointBar } from './point-bar';
import { pointLabel, waypointName } from './point-label';
import { usePlan } from './use-plan';

const serverMessage = (error: unknown): string | undefined =>
  isAxiosError(error) ? error.response?.data?.message : undefined;

function legProblem(error: unknown): string {
  switch (serverMessage(error)) {
    case 'ROUTING_NO_DATA':
      return m.route_planner_no_data();
    case 'ROUTING_NO_PATH':
      return m.route_planner_no_path();
    case 'ROUTING_TOO_FAR':
      return m.route_planner_too_far();
    default:
      return m.route_planner_unavailable();
  }
}

/** Draws a route on the map, or goes on with the planned one in the address */
export function RoutePlannerView() {
  const [search] = useSearchParams();
  const routeId = Number(search.get('route')) || null;
  const planner = useRoutePlannerQuery();
  const route = useRouteQuery(routeId ?? 0, routeId !== null);
  const appBar = useMemo(
    () => ({
      title: m.route_planner_title(),
      back: true,
      hideTabBar: true,
      fullHeight: true,
    }),
    [],
  );
  useAppBar(appBar);

  const draftKey = route.data
    ? `${route.data.routeId}:${route.data.updatedAt}`
    : 'new';
  const initial = useMemo(
    () =>
      readDraft(draftKey) ??
      (route.data ? planOfRoute(route.data, waypointName) : EMPTY_PLAN),
    // Read once for a route: saving changes both, and the page is left then
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [routeId, route.isPending],
  );

  if (planner.isPending || (routeId !== null && route.isPending))
    return <PageLoader />;
  if (!planner.data?.available) return <Notice>{m.route_planner_off()}</Notice>;
  if (routeId !== null && !route.data)
    return <Notice>{m.routes_load_failed()}</Notice>;
  if (!initial) return <Notice>{m.route_planner_imported()}</Notice>;
  return (
    <Planner
      key={routeId ?? 'new'}
      routeId={routeId}
      initial={initial}
      draftKey={draftKey}
    />
  );
}

const Notice = ({ children }: { children: React.ReactNode }) => (
  <p className="p-6 text-center text-sm text-muted-foreground">{children}</p>
);

function Planner({
  routeId,
  initial,
  draftKey,
}: {
  routeId: number | null;
  initial: Plan;
  draftKey: string;
}) {
  const navigate = useNavigate();
  const { plan, canUndo, draw, write, undo } = usePlan(initial, draftKey);
  const save = useSavePlannedRouteMutation(routeId);
  const [base, setBase] = useState<PlannerBase>('topo');
  const sport = mapSportOfPlan(plan.profile);
  const [noteSlot, setNoteSlot] = useState<HTMLElement | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [straight, setStraight] = useState(false);
  const [here, setHere] = useState<[number, number] | null>(null);
  const [clearing, setClearing] = useState(false);
  const { points } = plan;

  const queries = planLegs(plan);
  const legs = useRouteLegQueries(queries);
  const answers = legs.map(({ data }) => data);
  const known = answers.findIndex((answer) => !answer);
  const drawing = JSON.stringify(queries);
  const arrived = legs.map(({ dataUpdatedAt }) => dataUpdatedAt).join();
  const joined = useMemo(
    () =>
      joinLegs(
        answers
          .slice(0, known === -1 ? undefined : known)
          .flatMap((answer) => answer ?? []),
      ),
    // Joining thousands of points on each key typed would be slow: only when
    // a leg is another one or has arrived
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [drawing, arrived],
  );
  const metres = useMemo(() => {
    const along = metresAlong(joined.line);
    return joined.indexes.map((index) => along[index] ?? 0);
  }, [joined]);
  const course = useMemo(() => {
    const line = withAltitudes(joined.line);
    return line && courseAlong(line);
  }, [joined]);
  const failed = legs.findIndex(({ isError }) => isError);
  const drawn: DrawnLeg[] = queries.map(({ from, to }, index) => {
    const line = answers[index]?.line;
    return {
      key: points[index + 1].id,
      line: line
        ? line.map(([latitude, longitude]) => [latitude, longitude])
        : [from, to],
      state: line ? 'ready' : legs[index].isError ? 'failed' : 'loading',
    };
  });

  const full = points.length >= MAX_ROUTE_PLAN_POINTS;
  const change = (id: string, next: Partial<PlanPoint>) =>
    points.map((point) => (point.id === id ? { ...point, ...next } : point));
  const add = (at: [number, number]) => {
    if (!full) draw({ points: [...points, planPoint(at, { straight })] });
  };
  const drawAll = (next: PlanPoint[] | null) => {
    if (next) draw({ points: next });
    else toast.error(m.route_planner_full({ count: MAX_ROUTE_PLAN_POINTS }));
  };
  const locate = () =>
    navigator.geolocation?.getCurrentPosition(
      ({ coords }) => setHere([coords.latitude, coords.longitude]),
      () => toast.error(m.route_planner_locate_failed()),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );

  const setWaypoint = (id: string, waypoint: boolean) =>
    draw({ points: change(id, { waypoint }) });
  const remove = (id: string) => {
    draw({ points: withoutPoint(points, id) });
    setSelected(null);
  };
  const numbers = waypointNumbers(points);
  const label = (index: number) =>
    pointLabel(
      points[index],
      index,
      index === points.length - 1,
      numbers[index],
    );
  const chosen = points.findIndex(({ id }) => id === selected);

  const submit = () => {
    if (joined.line.length > MAX_ROUTE_LINE_POINTS) {
      toast.error(m.route_planner_too_long());
      return;
    }
    const name = plan.name.trim() || m.route_planner_new_name();
    const body = planToSave(plan, name, joined, waypointName);
    if (
      body.points.filter(({ waypoint }) => waypoint).length >
      MAX_COURSE_WAYPOINTS
    ) {
      toast.error(
        m.route_planner_waypoint_limit({ count: MAX_COURSE_WAYPOINTS }),
      );
      return;
    }
    save.mutate(body, {
      onSuccess: (route) => {
        writeDraft(draftKey, null);
        toast.success(m.routes_saved());
        navigate(routesPath(route.routeId), { replace: true });
      },
      onError: (error) => {
        switch (serverMessage(error)) {
          case 'ROUTE_LIMIT':
            return toast.error(m.route_planner_route_limit());
          case 'ROUTE_TOO_LONG':
            return toast.error(m.route_planner_too_long());
          case 'ROUTE_TOO_SHORT':
            return toast.error(m.route_planner_too_short());
          case 'ROUTE_NO_ALTITUDE':
            return toast.error(m.route_planner_no_altitude());
          default:
            return toast.error(m.routes_save_failed());
        }
      },
    });
  };
  const ready = points.length > 1 && known === -1;

  return (
    // On larger screens the chat button keeps its corner below the panel
    <div className="flex min-h-0 flex-1 flex-col md:h-[calc(100dvh-5.5rem)] md:flex-none md:gap-4 md:p-4 md:pb-0">
      <PageTitle desktopOnly>{m.route_planner_title()}</PageTitle>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row md:rounded-lg md:border">
        <div className="relative min-h-0 flex-[11] md:flex-1">
          <PlannerMap
            base={base}
            sport={sport}
            points={points}
            legs={drawn}
            selected={selected}
            here={here}
            noteSlot={noteSlot}
            onAdd={add}
            onSplit={(leg, at) => {
              if (full) return;
              const next = splitLeg(points, leg, at);
              draw({ points: next });
              // Often set for a waypoint there: offered at once
              setSelected(next[leg + 1].id);
            }}
            onMove={(id, to) =>
              draw({ points: change(id, { latlng: planPoint(to).latlng }) })
            }
            onSelect={setSelected}
          />
          <div
            role="toolbar"
            aria-label={m.route_planner_tools()}
            className="absolute top-3 right-3 z-10 flex gap-2 max-md:left-3 max-md:flex-wrap max-md:justify-between max-md:gap-1 md:flex-col"
          >
            <Tool
              icon={Undo2}
              label={m.route_planner_undo()}
              disabled={!canUndo}
              onClick={undo}
            />
            <Tool
              icon={Spline}
              label={m.route_planner_straight_next()}
              pressed={straight}
              onClick={() => setStraight(!straight)}
            />
            <Tool
              icon={Repeat}
              label={m.route_planner_out_and_back()}
              disabled={points.length < 2}
              onClick={() => drawAll(outAndBack(points))}
            />
            <Tool
              icon={Route}
              label={m.route_planner_loop()}
              disabled={points.length < 2}
              onClick={() => drawAll(closeLoop(points))}
            />
            <Tool
              icon={LocateFixed}
              label={m.route_planner_locate()}
              onClick={locate}
            />
            {outdoorMapsEnabled() ? (
              <MapPicker sport={sport} without={['gradient']} />
            ) : (
              <Tool
                icon={Mountain}
                label={m.route_planner_topo()}
                pressed={base === 'topo'}
                onClick={() => setBase(base === 'topo' ? 'streets' : 'topo')}
              />
            )}
            <Tool
              icon={Eraser}
              label={m.route_planner_clear()}
              disabled={!points.length}
              onClick={() => setClearing(true)}
            />
          </div>
          <div className="pointer-events-none absolute inset-x-3 bottom-8 z-10 flex flex-col items-center gap-2 *:pointer-events-auto">
            {/* Above what is said about the points: it is never covered */}
            <div ref={setNoteSlot} className="max-w-full empty:hidden" />
            {failed !== -1 && (
              <p
                role="alert"
                className="w-full rounded-md border bg-background/95 p-3 text-sm shadow-md"
              >
                {m.route_planner_leg_failed({
                  from: label(failed),
                  to: label(failed + 1),
                })}{' '}
                {legProblem(legs[failed].error)}{' '}
                <button
                  type="button"
                  className="font-medium underline"
                  onClick={() => void legs[failed].refetch()}
                >
                  {m.route_planner_retry()}
                </button>
              </p>
            )}
            {chosen !== -1 && (
              <PointBar
                label={label(chosen)}
                waypoint={chosen === 0 ? null : points[chosen].waypoint}
                onWaypoint={(next) => setWaypoint(points[chosen].id, next)}
                onRemove={() => remove(points[chosen].id)}
                onClose={() => setSelected(null)}
              />
            )}
          </div>
        </div>
        <div className="flex min-h-0 flex-[9] flex-col border-t md:w-88 md:flex-none md:border-t-0 md:border-l">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <PlannerPanel
              plan={plan}
              course={course}
              metres={metres}
              selected={selected}
              onSelect={setSelected}
              onWrite={write}
              onProfile={(profile) => draw({ profile })}
              onPoint={(id, next) => write({ points: change(id, next) })}
              onWaypoint={setWaypoint}
              onStraight={(id, next) =>
                draw({ points: change(id, { straight: next }) })
              }
              onRemove={remove}
            />
          </div>
          <div className="border-t p-3 pb-[max(0.75rem,var(--safe-bottom,0px))]">
            <Button
              className="w-full max-md:h-11"
              disabled={!ready || save.isPending}
              onClick={submit}
            >
              {m.route_planner_save()}
            </Button>
          </div>
        </div>
      </div>
      <ConfirmAction
        open={clearing}
        onClose={() => setClearing(false)}
        onConfirm={() => {
          setClearing(false);
          draw({ points: [] });
        }}
        title={m.route_planner_clear()}
        message={m.route_planner_clear_confirm()}
      />
    </div>
  );
}

function Tool({
  icon: Icon,
  label,
  pressed,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'size-11 bg-background shadow-md disabled:opacity-60 dark:bg-background',
        pressed && 'border-primary text-primary ring-1 ring-primary',
      )}
    >
      <Icon className="size-5" />
    </Button>
  );
}
