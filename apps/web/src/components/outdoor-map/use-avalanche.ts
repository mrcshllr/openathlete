import { useAvalancheBulletinsQuery } from '@/api/avalanche';
import type { Map as LeafletMap } from 'leaflet';
import { useEffect, useMemo, useState } from 'react';
import { useMap, useMapEvents } from 'react-leaflet';

import { avalancheSlopes, regionReports } from './avalanche-report';
import { AVALANCHE_ZOOM } from './avalanche-tile-url';

/** A bulletin can end while the map is open */
const TICK_MS = 30_000;
/** Degrees: the rectangle asked for does not change with each move */
const GRID = 0.25;

type Box = [number, number, number, number];

interface View {
  center: [number, number];
  box: Box;
  /** Close enough for the slopes */
  isNear: boolean;
}

function viewOf(map: LeafletMap): View {
  const bounds = map.getBounds();
  const { lat, lng } = map.getCenter();
  return {
    center: [lat, lng],
    box: [
      Math.max(-180, bounds.getWest()),
      Math.max(-85, bounds.getSouth()),
      Math.min(180, bounds.getEast()),
      Math.min(85, bounds.getNorth()),
    ],
    // Leaflet counts one zoom more than MapLibre
    isNear: map.getZoom() > AVALANCHE_ZOOM,
  };
}

const askedBox = ([west, south, east, north]: Box) =>
  [
    Math.max(-180, Math.floor(west / GRID) * GRID),
    Math.max(-85, Math.floor(south / GRID) * GRID),
    Math.min(180, Math.ceil(east / GRID) * GRID),
    Math.min(85, Math.ceil(north / GRID) * GRID),
  ].join(',');

/** The bulletins for what the map around shows, while they are wanted */
export function useAvalanche(isOn: boolean) {
  const map = useMap();
  // Null until the map has a place
  const [view, setView] = useState<View | null>(null);
  const [now, setNow] = useState(() => new Date());
  useMapEvents({
    moveend: () => {
      if (isOn) setView(viewOf(map));
    },
  });
  useEffect(() => {
    if (!isOn) return;
    setNow(new Date());
    map.whenReady(() => setView(viewOf(map)));
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, [map, isOn]);

  const { data, isPending, isError, isPlaceholderData } =
    useAvalancheBulletinsQuery(
      isOn && view?.isNear ? askedBox(view.box) : null,
    );
  const reports = useMemo(
    () => (data ? regionReports(data, now) : []),
    [data, now],
  );
  const slopes = useMemo(() => avalancheSlopes(reports), [reports]);
  return {
    now,
    slopes,
    reports,
    bulletins: data?.bulletins ?? [],
    isNear: view?.isNear ?? true,
    /** The region in the middle of the map */
    here: view
      ? reports.find(({ shape }) => shape.contains(view.center))
      : undefined,
    inSight: view ? reports.filter(({ shape }) => shape.touches(view.box)) : [],
    isLoading: isPending || isPlaceholderData,
    /** Nothing is known at all */
    isUnreachable: isError && !data,
    /** A newer bulletin than those known may be missing */
    isIncomplete: isError || (data?.incomplete ?? false),
  };
}

export type Avalanche = ReturnType<typeof useAvalanche>;
