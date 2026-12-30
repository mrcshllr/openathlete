import { useRouteTerrainQuery } from '@/api/route';
import { Button } from '@/components/ui/button';
import { useUnits } from '@/hooks/use-units';
import { m } from '@/paraglide/messages';
import { isAxiosError } from 'axios';
import { Mountain } from 'lucide-react';

import {
  ROUTE_TERRAIN_CLASSES,
  ROUTE_TERRAIN_REACH,
  RouteTerrainSummary,
} from '@openathlete/shared';

import { TERRAIN_COLORS, terrainLabel } from './terrain-class';

/** Whether the route leads past steep ground, asked for with a press */
export function RouteTerrainSection({
  summary,
  query,
  onCheck,
}: {
  /** Null until it is known */
  summary: RouteTerrainSummary | null;
  query: ReturnType<typeof useRouteTerrainQuery>;
  onCheck: () => void;
}) {
  return (
    <section className="space-y-3" data-route-terrain>
      <div className="space-y-0.5">
        <h3 className="text-sm font-medium">{m.routes_terrain()}</h3>
        <p className="text-sm text-muted-foreground">
          {m.routes_terrain_description({ metres: ROUTE_TERRAIN_REACH })}
        </p>
      </div>
      {summary ? (
        <Result summary={summary} />
      ) : (
        <Button variant="outline" onClick={onCheck} disabled={query.isFetching}>
          <Mountain className="size-4" />
          {query.isFetching ? m.routes_terrain_checking() : m.routes_terrain()}
        </Button>
      )}
      {query.isError && !query.isFetching && (
        <p role="alert" className="text-sm text-destructive">
          {isAxiosError(query.error) && query.error.response?.status === 422
            ? m.routes_terrain_too_long()
            : m.routes_terrain_failed()}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {m.routes_terrain_warning()}
      </p>
    </section>
  );
}

function Result({ summary }: { summary: RouteTerrainSummary }) {
  const units = useUnits();
  const length = (metres: number) =>
    `${units.formatDist(metres)} ${units.distanceLabel}`;
  if (summary.steepest === null)
    return <p className="text-sm">{m.routes_terrain_no_data()}</p>;
  return (
    <div className="space-y-2 text-sm">
      <p>
        {m.routes_terrain_steepest({ degrees: Math.floor(summary.steepest) })}
      </p>
      <dl className="space-y-1">
        {ROUTE_TERRAIN_CLASSES.map((from) => (
          <div key={from} className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-3 rounded-full border"
              style={{ backgroundColor: TERRAIN_COLORS[from] }}
            />
            <dt className="flex-1">{terrainLabel(from)}</dt>
            <dd className="tabular-nums">{length(summary.metres[from])}</dd>
          </div>
        ))}
      </dl>
      {summary.unknown > 0 && (
        <p className="font-medium">
          {m.routes_terrain_unknown({ distance: length(summary.unknown) })}
        </p>
      )}
    </div>
  );
}
