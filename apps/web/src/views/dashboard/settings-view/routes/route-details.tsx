import {
  useRemoveRouteMutation,
  useRoutePlannerQuery,
  useRouteQuery,
  useRouteTerrainQuery,
  useUpdateRouteMutation,
} from '@/api/route';
import { ConfirmAction } from '@/components/confirm-action';
import { Map } from '@/components/map/map';
import { mapSportOfPlan } from '@/components/outdoor-map/map-sport-of-plan';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useUnits } from '@/hooks/use-units';
import { m } from '@/paraglide/messages';
import { routePlannerPath } from '@/routes/paths';
import { PencilLine, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import {
  MAX_COURSE_WAYPOINTS,
  RouteDto,
  RouteSummaryDto,
  RouteTerrainSummary,
  RouteWaypointDto,
  summarizeRouteTerrain,
} from '@openathlete/shared';

import { RouteMapSection } from './route-map-section';
import { RouteTerrainSection } from './route-terrain-section';
import { TERRAIN_COLORS, terrainLabel } from './terrain-class';

/** The line is drawn from at most this many points */
const MAP_POINTS = 2000;

/** A waypoint as it is typed: its distance is text until it is saved */
interface Row {
  name: string;
  distance: string;
  lap: boolean;
}

/** An open route: its map, name, waypoints and offline map */
export function RouteDetails({
  route,
  onRemoved,
}: {
  route: RouteSummaryDto;
  onRemoved: () => void;
}) {
  const { data } = useRouteQuery(route.routeId);
  const planner = useRoutePlannerQuery();
  const remove = useRemoveRouteMutation();
  const [removing, setRemoving] = useState(false);
  const [checking, setChecking] = useState(false);
  const terrain = useRouteTerrainQuery(route, checking);
  const summary = useMemo(
    () =>
      data && terrain.data
        ? summarizeRouteTerrain(data.profile.distance, terrain.data.steepness)
        : null,
    [data, terrain.data],
  );

  if (!data)
    return (
      <div className="p-4">
        <Skeleton className="h-60 w-full" />
      </div>
    );
  return (
    <div className="space-y-6 border-t p-4">
      <RouteLine route={data} terrain={summary} />
      {data.plan && planner.data?.available && (
        <Button variant="outline" asChild>
          <Link to={routePlannerPath(route.routeId)}>
            <PencilLine className="size-4" />
            {m.route_planner_edit()}
          </Link>
        </Button>
      )}
      <RouteForm
        // The fields start from what is stored, also after a save
        key={data.updatedAt}
        route={data}
      />
      <RouteTerrainSection
        summary={summary}
        query={terrain}
        onCheck={() => (checking ? void terrain.refetch() : setChecking(true))}
      />
      <RouteMapSection map={route.map} route={data} />
      <Button
        variant="ghost"
        className="text-destructive"
        onClick={() => setRemoving(true)}
      >
        <Trash2 className="size-4" />
        {m.routes_remove()}
      </Button>
      <ConfirmAction
        open={removing}
        onClose={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false);
          remove.mutate(route.routeId, {
            onSuccess: onRemoved,
            onError: () => toast.error(m.routes_save_failed()),
          });
        }}
        title={m.routes_remove()}
        message={m.routes_remove_confirm()}
      />
    </div>
  );
}

function RouteLine({
  route,
  terrain,
}: {
  route: RouteDto;
  terrain: RouteTerrainSummary | null;
}) {
  const { distance, latlng } = route.profile;
  const step = Math.max(1, Math.ceil(latlng.length / MAP_POINTS));
  const [polyline, altitude] = useMemo(() => {
    const drawn = (_: unknown, index: number) =>
      index % step === 0 || index === latlng.length - 1;
    return [latlng.filter(drawn), route.profile.altitude.filter(drawn)];
  }, [latlng, route.profile.altitude, step]);
  const pins = route.waypoints.map((waypoint) => {
    const after = distance.findIndex((metres) => metres >= waypoint.distance);
    return latlng[after === -1 ? latlng.length - 1 : after];
  });
  const steep = terrain?.stretches.map(({ from, range: [first, last] }) => ({
    key: `${first}`,
    // On to the next point: a single one would be a dot
    range: [
      Math.floor(first / step),
      Math.min(polyline.length - 1, Math.floor(last / step) + 1),
    ] as [number, number],
    label: terrainLabel(from),
    color: TERRAIN_COLORS[from],
  }));
  return (
    <div role="group" aria-label={route.name}>
      <Map
        polyline={polyline}
        pins={pins}
        highlights={steep}
        sport={mapSportOfPlan(route.plan?.profile)}
        altitude={altitude}
        className="h-60 w-full rounded-md"
      />
    </div>
  );
}

function RouteForm({ route }: { route: RouteDto }) {
  const units = useUnits();
  const update = useUpdateRouteMutation(route.routeId);
  const [name, setName] = useState(route.name);
  const [rows, setRows] = useState<Row[]>(() =>
    route.waypoints.map((waypoint) => ({
      name: waypoint.name,
      distance: units.formatDist(waypoint.distance),
      lap: waypoint.lap,
    })),
  );
  const change = (index: number, next: Partial<Row>) =>
    setRows((before) =>
      before.map((row, at) => (at === index ? { ...row, ...next } : row)),
    );

  const save = () => {
    const metresPerUnit = 1 / units.distanceValue(1);
    const waypoints: RouteWaypointDto[] = [];
    for (const row of rows) {
      // A line left empty is no waypoint
      if (!row.name.trim() && !row.distance.trim()) continue;
      // Not touched: its exact place, not the rounded one of the field
      const stored = route.waypoints.find(
        (waypoint) => units.formatDist(waypoint.distance) === row.distance,
      );
      const distance =
        stored?.distance ??
        Number(row.distance.replace(',', '.')) * metresPerUnit;
      if (!row.name.trim() || !(distance > 0) || distance >= route.distance) {
        toast.error(m.routes_waypoint_invalid({ name: row.name || '?' }));
        return;
      }
      waypoints.push({ name: row.name.trim(), distance, lap: row.lap });
    }
    update.mutate(
      { name: name.trim() || route.name, waypoints },
      {
        onSuccess: () => toast.success(m.routes_saved()),
        onError: () => toast.error(m.routes_save_failed()),
      },
    );
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="route-name">{m.name()}</Label>
        <Input
          id="route-name"
          value={name}
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">{m.race_plan_waypoints()}</p>
        {rows.length > 0 && (
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto] items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {m.race_plan_waypoint_name()}
            </span>
            <span className="text-xs text-muted-foreground">
              {units.distanceLabel}
            </span>
            <span className="text-xs text-muted-foreground">
              {m.routes_waypoint_lap()}
            </span>
            <span />
            {rows.map((row, index) => (
              <div
                // Rows have no identity of their own until they are saved
                key={index}
                className="contents"
                data-route-waypoint
              >
                <Input
                  value={row.name}
                  onChange={(event) =>
                    change(index, { name: event.target.value })
                  }
                  aria-label={m.race_plan_waypoint_name()}
                  maxLength={60}
                />
                <Input
                  value={row.distance}
                  onChange={(event) =>
                    change(index, { distance: event.target.value })
                  }
                  aria-label={units.distanceLabel}
                  inputMode="decimal"
                />
                <Switch
                  checked={row.lap}
                  onCheckedChange={(lap) => change(index, { lap })}
                  aria-label={m.routes_waypoint_lap()}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="max-md:w-11"
                  onClick={() =>
                    setRows((before) => before.filter((_, at) => at !== index))
                  }
                  aria-label={m.race_plan_waypoint_remove()}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={rows.length >= MAX_COURSE_WAYPOINTS}
          onClick={() =>
            setRows((before) => [
              ...before,
              { name: '', distance: '', lap: true },
            ])
          }
        >
          <Plus className="size-4" />
          {m.race_plan_waypoint_add()}
        </Button>
      </div>
      <Button onClick={save} disabled={update.isPending}>
        {m.save()}
      </Button>
    </div>
  );
}
