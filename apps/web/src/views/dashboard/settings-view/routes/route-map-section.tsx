import {
  useBuildRouteMapMutation,
  useRemoveRouteMapMutation,
} from '@/api/route';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { m } from '@/paraglide/messages';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import {
  MAX_ROUTE_MAP_TILES,
  ROUTE_MAP_TILE_BYTES,
  ROUTE_MAP_WIDTHS,
  RouteDto,
  RouteMapDetail,
  RouteMapDto,
  routeMapTiles,
} from '@openathlete/shared';

const megabytes = (bytes: number) =>
  Math.max(1, Math.round(bytes / 1_000_000)).toLocaleString();

const widthLabel = (metres: number) =>
  metres >= 1000 ? `${metres / 1000} km` : `${metres} m`;

const DETAIL_LABELS: Record<RouteMapDetail, () => string> = {
  normal: () => m.routes_map_detail_normal(),
  fine: () => m.routes_map_detail_fine(),
};

/** What the map is doing, in a sentence */
function mapState(map: RouteMapDto): string {
  if (map.status === 'READY')
    return m.routes_map_ready({ size: megabytes(map.bytes) });
  if (map.status === 'BUILDING')
    return m.routes_map_building({
      percent: Math.floor((100 * map.done) / Math.max(1, map.total)),
    });
  return map.failure === 'OUTSIDE'
    ? m.routes_map_outside()
    : m.routes_map_failed();
}

/** The offline map of a route: how wide and how fine, and how far it is */
export function RouteMapSection({
  route,
  map,
}: {
  route: RouteDto;
  /** From the list, which is read again while it is built */
  map: RouteMapDto | null;
}) {
  const build = useBuildRouteMapMutation(route.routeId);
  const remove = useRemoveRouteMapMutation(route.routeId);
  const [width, setWidth] = useState(map?.width ?? 1000);
  const [detail, setDetail] = useState<RouteMapDetail>(map?.detail ?? 'normal');
  const { latlng } = route.profile;
  const tiles = useMemo(
    () => routeMapTiles(latlng, width, detail, MAX_ROUTE_MAP_TILES).length,
    [latlng, width, detail],
  );
  const tooLarge = tiles > MAX_ROUTE_MAP_TILES;
  const onError = () => toast.error(m.routes_save_failed());

  return (
    <section className="space-y-3" data-route-map={map?.status ?? 'NONE'}>
      <div className="space-y-0.5">
        <h3 className="text-sm font-medium">{m.routes_map()}</h3>
        <p className="text-sm text-muted-foreground">
          {m.routes_map_description()}
        </p>
      </div>
      <div className="flex flex-wrap gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="route-map-width">{m.routes_map_width()}</Label>
          <Select
            value={String(width)}
            onValueChange={(value) => setWidth(Number(value))}
          >
            <SelectTrigger id="route-map-width" className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROUTE_MAP_WIDTHS.map((metres) => (
                <SelectItem key={metres} value={String(metres)}>
                  {widthLabel(metres)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="route-map-detail">{m.routes_map_detail()}</Label>
          <Select
            value={detail}
            onValueChange={(value) => setDetail(value as RouteMapDetail)}
          >
            <SelectTrigger id="route-map-detail" className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(DETAIL_LABELS) as RouteMapDetail[]).map((level) => (
                <SelectItem key={level} value={level}>
                  {DETAIL_LABELS[level]()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {tooLarge
          ? m.routes_map_too_large()
          : m.routes_map_size({
              size: megabytes(tiles * ROUTE_MAP_TILE_BYTES),
              tiles: tiles.toLocaleString(),
            })}
      </p>
      {map && (
        <p className="text-sm" role="status">
          {mapState(map)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={tooLarge || build.isPending || map?.status === 'BUILDING'}
          onClick={() => build.mutate({ width, detail }, { onError })}
        >
          {map ? m.routes_map_rebuild() : m.routes_map_build()}
        </Button>
        {map && (
          <Button
            variant="ghost"
            disabled={remove.isPending}
            onClick={() => remove.mutate(undefined, { onError })}
          >
            {m.routes_map_remove()}
          </Button>
        )}
      </div>
      {map && (
        <p className="text-xs text-muted-foreground">{map.attribution}</p>
      )}
    </section>
  );
}
