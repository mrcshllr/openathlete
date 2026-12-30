import {
  useCreateMapAreaMutation,
  useMapAreasQuery,
  useMapCoverageQuery,
  useMapPlacesMutation,
  useUpdateMapAreaMutation,
} from '@/api/map-area';
import { useRouteQuery, useRoutesQuery } from '@/api/route';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useUnits } from '@/hooks/use-units';
import { m } from '@/paraglide/messages';
import { getLocale } from '@/paraglide/runtime';
import { Download, MapPin, Search } from 'lucide-react';
import { Suspense, lazy, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import {
  DEFAULT_MAP_POIS,
  MAX_MAP_AREA_TILES,
  MapAreaDto,
  MapAreaShapeDto,
  MapBounds,
  MapPlaceDto,
  ROUTE_MAP_WIDTHS,
  mapAreaEstimate,
  mapBoundsAlong,
  mapBoundsOverlap,
} from '@openathlete/shared';

import {
  SettingsEmpty,
  SettingsPanel,
  SettingsRowsSkeleton,
} from '../../settings-section';
import { watchPagePath } from '../watch-page-path';
import { ChoiceRow } from '../watch-rows';
import { boundsAround, centerOf, moveBounds } from './area-bounds';
import { OpenRow } from './area-page';
import { boundsLabel, megabytes, poisLabel, widthLabel } from './area-text';
import { PoisDialog } from './pois-dialog';

const AreaMap = lazy(() => import('./area-map'));

/** Until the server has said where there are maps: Garmisch */
const FIRST: [number, number] = [47.49, 11.1];

/** Chooses a new area, or another shape for the one it names */
export function AreaShapePage({ mapAreaId }: { mapAreaId: number | null }) {
  const areas = useMapAreasQuery();
  const coverage = useMapCoverageQuery();
  if (areas.isPending || coverage.isPending)
    return <SettingsRowsSkeleton count={4} />;
  const area = areas.data?.areas.find((item) => item.mapAreaId === mapAreaId);
  if (!areas.data || (mapAreaId !== null && !area))
    return <SettingsEmpty>{m.watch_maps_load_failed()}</SettingsEmpty>;
  // Without the coverage the server decides
  return (
    <ShapeForm
      area={area ?? null}
      coverage={coverage.data?.regions.map(({ bbox }) => bbox) ?? null}
    />
  );
}

function ShapeForm({
  area,
  coverage,
}: {
  area: MapAreaDto | null;
  coverage: MapBounds[] | null;
}) {
  const navigate = useNavigate();
  const units = useUnits();
  const routes = useRoutesQuery();
  const create = useCreateMapAreaMutation();
  const update = useUpdateMapAreaMutation(area?.mapAreaId ?? 0);
  const [kind, setKind] = useState<'bbox' | 'route'>(
    area && area.width !== null ? 'route' : 'bbox',
  );
  const [bounds, setBounds] = useState<MapBounds>(() => {
    if (area && area.width === null) return area.bbox;
    const known = !coverage || coverage.some((region) => within(region, FIRST));
    return boundsAround(known ? FIRST : centerOf(coverage[0]));
  });
  // What the map shows; dragging leaves it where it is
  const [focus, setFocus] = useState(bounds);
  const [routeId, setRouteId] = useState<number | null>(area?.routeId ?? null);
  const [width, setWidth] = useState(area?.width ?? 1000);
  const [name, setName] = useState('');
  const [found, setFound] = useState<string | null>(null);
  const [pois, setPois] = useState(DEFAULT_MAP_POIS);
  const [choosing, setChoosing] = useState(false);

  const route = useRouteQuery(
    routeId ?? 0,
    kind === 'route' && routeId !== null,
  );
  const line = route.data?.profile.latlng;
  const strip = useMemo(() => (line ? { line, width } : null), [line, width]);
  const enclosing = useMemo(
    () => strip && mapBoundsAlong(strip.line, strip.width),
    [strip],
  );
  const shown = kind === 'bbox' ? bounds : enclosing;
  const estimate = useMemo(
    () =>
      kind === 'bbox'
        ? mapAreaEstimate({ bbox: bounds })
        : strip && mapAreaEstimate(strip),
    [kind, bounds, strip],
  );
  const tooLarge = (estimate?.tiles ?? 0) > MAX_MAP_AREA_TILES;
  const outside =
    shown !== null &&
    coverage !== null &&
    !coverage.some((region) => mapBoundsOverlap(region, shown));
  const defaultName =
    (kind === 'route' ? route.data?.name : found) ?? m.watch_map_default_name();

  const submit = () => {
    const shape: MapAreaShapeDto | null =
      kind === 'bbox'
        ? { bbox: bounds }
        : routeId !== null
          ? { routeId, width }
          : null;
    if (!shape) return;
    const options = {
      onError: () => toast.error(m.watch_maps_save_failed()),
      onSuccess: ({ mapAreaId }: MapAreaDto) =>
        navigate(watchPagePath('map-area', { area: mapAreaId }), {
          replace: true,
        }),
    };
    if (area) update.mutate({ shape }, options);
    else
      create.mutate(
        { name: (name.trim() || defaultName).slice(0, 60), pois, shape },
        options,
      );
  };

  return (
    <div className="space-y-4">
      <Tabs
        value={kind}
        onValueChange={(value) => setKind(value as typeof kind)}
      >
        <TabsList className="w-full">
          <TabsTrigger value="bbox">{m.watch_maps_section()}</TabsTrigger>
          <TabsTrigger value="route">{m.watch_maps_along()}</TabsTrigger>
        </TabsList>
      </Tabs>

      {kind === 'bbox' ? (
        <PlaceSearch
          onPick={({ name: place, latlng }) => {
            const next = moveBounds(bounds, latlng);
            setBounds(next);
            setFocus(next);
            setFound(place);
          }}
        />
      ) : routes.data?.length === 0 ? (
        <SettingsEmpty>{m.watch_map_no_routes()}</SettingsEmpty>
      ) : (
        <SettingsPanel>
          <ChoiceRow<number | null>
            id="watch-map-route"
            title={m.watch_group_route()}
            description={
              route.data &&
              `${units.formatDist(route.data.distance)} ${units.distanceLabel}`
            }
            value={routeId}
            choices={routes.data?.map((item) => item.routeId) ?? []}
            label={(id) =>
              routes.data?.find((item) => item.routeId === id)?.name ?? ''
            }
            placeholder={m.watch_map_choose_route()}
            onChange={setRouteId}
          />
          <ChoiceRow<number>
            id="watch-map-width"
            title={m.watch_map_width()}
            value={width}
            choices={[...ROUTE_MAP_WIDTHS]}
            label={widthLabel}
            onChange={setWidth}
          />
        </SettingsPanel>
      )}

      {(kind === 'bbox' || strip) && (
        <div className="space-y-2">
          <div className="h-[min(26rem,55dvh)] overflow-hidden rounded-2xl border">
            <Suspense fallback={<Skeleton className="size-full" />}>
              <AreaMap
                key={kind}
                bounds={shown}
                strip={kind === 'route' ? strip : null}
                coverage={coverage ?? undefined}
                focus={kind === 'route' && enclosing ? enclosing : focus}
                onChange={kind === 'bbox' ? setBounds : ignore}
              />
            </Suspense>
          </div>
          {kind === 'bbox' && (
            <p className="px-1 text-sm text-muted-foreground">
              {m.watch_map_drag_hint()}
            </p>
          )}
        </div>
      )}

      {estimate && shown && (
        <dl className="grid grid-cols-2 gap-3">
          <Figure label={m.watch_map_size()} value={boundsLabel(shown)} />
          <Figure
            label={m.watch_map_storage()}
            value={m.watch_map_about({ size: megabytes(estimate.bytes) })}
          />
        </dl>
      )}

      {!area && (
        <>
          <SettingsPanel>
            <OpenRow
              icon={<MapPin className="size-5" />}
              title={m.watch_pois()}
              value={poisLabel(pois)}
              onOpen={() => setChoosing(true)}
            />
          </SettingsPanel>
          <div className="space-y-1.5">
            <Label htmlFor="watch-map-name">{m.name()}</Label>
            <Input
              id="watch-map-name"
              value={name}
              placeholder={defaultName}
              maxLength={60}
              autoComplete="off"
              onChange={(change) => setName(change.target.value)}
            />
          </div>
        </>
      )}

      {(outside || tooLarge) && (
        <p className="px-1 text-sm text-destructive" role="alert">
          {outside ? m.watch_map_outside() : m.watch_map_too_large()}
        </p>
      )}
      <Button
        className="w-full"
        disabled={
          !estimate ||
          outside ||
          tooLarge ||
          create.isPending ||
          update.isPending
        }
        onClick={submit}
      >
        <Download className="size-4" />
        {m.watch_map_download()}
      </Button>

      {choosing && (
        <PoisDialog
          pois={pois}
          onApply={(next) => {
            setPois(next);
            setChoosing(false);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </div>
  );
}

/** A strip follows its route: the map can be moved, the strip cannot */
const ignore = () => {};

const within = (
  [west, south, east, north]: MapBounds,
  [latitude, longitude]: [number, number],
) =>
  west <= longitude &&
  longitude <= east &&
  south <= latitude &&
  latitude <= north;

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border bg-card px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-base font-semibold">{value}</dd>
    </div>
  );
}

/** Asks when submitted, not while typing: the search is a public service */
function PlaceSearch({ onPick }: { onPick: (place: MapPlaceDto) => void }) {
  const [text, setText] = useState('');
  const search = useMapPlacesMutation();
  return (
    <div className="space-y-2">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const q = text.trim();
          if (q.length > 1) search.mutate({ q, lang: getLocale() });
        }}
      >
        <Input
          type="search"
          value={text}
          placeholder={m.watch_map_search()}
          aria-label={m.watch_map_search()}
          maxLength={100}
          onChange={(change) => setText(change.target.value)}
        />
        <Button
          type="submit"
          variant="outline"
          aria-label={m.finder_open()}
          disabled={search.isPending || text.trim().length < 2}
        >
          <Search className="size-4" />
        </Button>
      </form>
      {search.isError ? (
        <p className="px-1 text-sm text-destructive">
          {m.watch_map_search_failed()}
        </p>
      ) : search.data?.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">
          {m.watch_map_search_none()}
        </p>
      ) : (
        search.data && (
          <SettingsPanel data-map-places>
            {search.data.map((place) => (
              <OpenRow
                key={place.latlng.join()}
                icon={<MapPin className="size-5" />}
                title={place.name}
                value={place.detail}
                onOpen={() => {
                  onPick(place);
                  search.reset();
                }}
              />
            ))}
          </SettingsPanel>
        )
      )}
    </div>
  );
}
