import { isOnWatch } from '@/api/map-area';
import { m } from '@/paraglide/messages';

import {
  MapAreaDto,
  MapBounds,
  MapPoiCategory,
  mapBoundsSize,
} from '@openathlete/shared';

export const megabytes = (bytes: number) =>
  Math.max(1, Math.round(bytes / 1_000_000)).toLocaleString();

export const boundsLabel = (bounds: MapBounds) => {
  const { width, height } = mapBoundsSize(bounds);
  return `${Math.round(width)} × ${Math.round(height)} km`;
};

export const widthLabel = (metres: number) =>
  metres >= 1000 ? `${metres / 1000} km` : `${metres} m`;

/** What an area covers, and what it takes once that is known */
export const areaLabel = (area: MapAreaDto) =>
  [
    area.width === null ? boundsLabel(area.bbox) : m.watch_maps_along(),
    ...(area.status === 'READY'
      ? [`${megabytes(area.mapBytes + area.heightBytes)} MB`]
      : []),
  ].join(', ');

export type AreaTone = 'busy' | 'done' | 'failed';

/** Text colours */
export const TONES: Record<AreaTone, string> = {
  busy: 'text-blue-700 dark:text-blue-400',
  done: 'text-emerald-700 dark:text-emerald-400',
  failed: 'text-destructive',
};

/** Where an area is on its way to the watch */
export function areaState(area: MapAreaDto): {
  text: string;
  tone: AreaTone;
  /** Percent of the step that runs */
  percent: number | null;
  /** Nothing goes on until the watch app is opened */
  waiting: boolean;
} {
  const { status, failure, progress, version, watch } = area;
  const state = (
    text: string,
    tone: AreaTone,
    percent: number | null = null,
    waiting = false,
  ) => ({ text, tone, percent, waiting });
  if (status === 'FAILED')
    return state(
      failure === 'OUTSIDE'
        ? m.watch_map_state_outside()
        : m.watch_map_state_failed(),
      'failed',
    );
  if (status === 'BUILDING')
    return state(
      m.watch_map_state_building({ percent: progress }),
      'busy',
      progress,
    );
  if (isOnWatch(area)) return state(m.watch_map_state_ready(), 'done');
  if (watch?.version === version)
    return state(
      m.watch_map_state_loading({ percent: watch.progress }),
      'busy',
      watch.progress,
    );
  return state(m.watch_map_state_waiting(), 'busy', null, true);
}

export const POI_TEXTS: Record<
  MapPoiCategory,
  { title: () => string; hint: () => string }
> = {
  WATER: {
    title: () => m.watch_poi_water(),
    hint: () => m.watch_poi_water_hint(),
  },
  SUMMIT: {
    title: () => m.watch_poi_summit(),
    hint: () => m.watch_poi_summit_hint(),
  },
  FOOD: {
    title: () => m.watch_poi_food(),
    hint: () => m.watch_poi_food_hint(),
  },
  STOP: {
    title: () => m.watch_poi_stop(),
    hint: () => m.watch_poi_stop_hint(),
  },
  OTHER: {
    title: () => m.watch_poi_other(),
    hint: () => m.watch_poi_other_hint(),
  },
};

export const poisLabel = (pois: MapPoiCategory[]) =>
  pois.length
    ? pois.map((poi) => POI_TEXTS[poi].title()).join(', ')
    : m.watch_pois_none();
