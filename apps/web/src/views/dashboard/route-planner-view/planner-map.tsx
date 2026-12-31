import { OutdoorLayers } from '@/components/outdoor-map/outdoor-layers';
import { outdoorMapsEnabled } from '@/components/outdoor-map/tile-maps';
import { useMapChoice } from '@/components/outdoor-map/use-map-choice';
import {
  DivIcon,
  DomEvent,
  LatLngBounds,
  type Marker as LeafletMarker,
} from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef } from 'react';
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';

import type { MapSport } from '@openathlete/shared';

import { PlanPoint, waypointNumbers } from './plan';
import { pointLabel } from './point-label';

export type PlannerBase = 'topo' | 'streets';

/** OpenTopoMap shows paths and contour lines, OpenStreetMap streets */
const BASES: Record<
  PlannerBase,
  { url: string; attribution: string; maxNativeZoom: number }
> = {
  topo: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
    maxNativeZoom: 17,
  },
  streets: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxNativeZoom: 19,
  },
};

export interface DrawnLeg {
  key: string;
  line: [number, number][];
  state: 'ready' | 'loading' | 'failed';
}

const LEG_STYLES = {
  ready: { color: '#e11d48', weight: 5, opacity: 0.9, dashArray: undefined },
  loading: { color: '#64748b', weight: 3, opacity: 0.8, dashArray: '4 8' },
  failed: { color: '#64748b', weight: 4, opacity: 1, dashArray: '2 10' },
};

const VIEW = 'openathlete-route-planner-view';
/** Europe, until the athlete has looked somewhere */
const FIRST_VIEW = { center: [48, 10] as [number, number], zoom: 5 };

function lastView(): typeof FIRST_VIEW {
  try {
    const view = JSON.parse(localStorage.getItem(VIEW) ?? 'null');
    return Array.isArray(view?.center) &&
      view.center.every(Number.isFinite) &&
      Number.isFinite(view.zoom)
      ? view
      : FIRST_VIEW;
  } catch {
    return FIRST_VIEW;
  }
}

/** The map to draw on: a tap adds a point, on the line one in between */
export function PlannerMap({
  base,
  sport,
  points,
  legs,
  selected,
  here,
  noteSlot,
  onAdd,
  onSplit,
  onMove,
  onSelect,
}: {
  /** Where the build has no outdoor maps */
  base: PlannerBase;
  /** Whose map it is drawn on, where it has them */
  sport: MapSport;
  points: PlanPoint[];
  legs: DrawnLeg[];
  selected: string | null;
  /** Where the athlete is, once asked for */
  here: [number, number] | null;
  /** For what the map has to say about its layers */
  noteSlot: HTMLElement | null;
  onAdd: (at: [number, number]) => void;
  onSplit: (leg: number, at: [number, number]) => void;
  onMove: (id: string, to: [number, number]) => void;
  onSelect: (id: string) => void;
}) {
  // Only what it opens with: afterwards the map stays where it is moved
  const opening = useMemo(
    () =>
      points.length > 1
        ? {
            bounds: new LatLngBounds(points.map(({ latlng }) => latlng)),
            boundsOptions: { padding: [32, 32] as [number, number] },
          }
        : points.length
          ? { center: points[0].latlng, zoom: 14 }
          : lastView(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const { url, attribution, maxNativeZoom } = BASES[base];
  const numbers = waypointNumbers(points);
  return (
    <MapContainer
      {...opening}
      maxZoom={19}
      // Leaflet stacks its panes up to z-index 1000: without a stacking
      // context of its own the map covers the sticky headers
      // Two fingers zoom on a phone, where the tools need the room
      className="stat-map isolate size-full max-md:[&_.leaflet-control-zoom]:hidden"
      zoomAnimation={false}
    >
      {outdoorMapsEnabled() ? (
        <SportLayers sport={sport} noteSlot={noteSlot} />
      ) : (
        <TileLayer
          key={base}
          url={url}
          attribution={attribution}
          maxNativeZoom={maxNativeZoom}
          maxZoom={19}
        />
      )}
      <MapHabits here={here} onAdd={onAdd} />
      {legs.map((leg) => (
        <Polyline
          key={`${leg.key}-${leg.state}`}
          positions={leg.line}
          pathOptions={LEG_STYLES[leg.state]}
          interactive={false}
        />
      ))}
      {legs.map((leg, index) => (
        // As wide as a finger, and not seen
        <Polyline
          key={`${leg.key}-touch`}
          positions={leg.line}
          pathOptions={{ weight: 24, opacity: 0 }}
          bubblingMouseEvents={false}
          eventHandlers={{
            click: ({ latlng }) => onSplit(index, [latlng.lat, latlng.lng]),
          }}
        />
      ))}
      {here && (
        <Marker
          position={here}
          interactive={false}
          keyboard={false}
          icon={HERE}
        />
      )}
      {points.map((point, index) => (
        <PointMarker
          key={point.id}
          point={point}
          index={index}
          number={numbers[index]}
          last={index === points.length - 1}
          selected={point.id === selected}
          onMove={onMove}
          onSelect={onSelect}
        />
      ))}
    </MapContainer>
  );
}

function SportLayers({
  sport,
  noteSlot,
}: {
  sport: MapSport;
  noteSlot: HTMLElement | null;
}) {
  return (
    <OutdoorLayers choice={useMapChoice(sport).choice} noteSlot={noteSlot} />
  );
}

const HERE = new DivIcon({
  className: '',
  iconSize: [18, 18],
  html: '<span class="block size-[18px] rounded-full border-[3px] border-white bg-blue-600 shadow-md"></span>',
});

function PointMarker({
  point,
  index,
  number,
  last,
  selected,
  onMove,
  onSelect,
}: {
  point: PlanPoint;
  index: number;
  /** Of a waypoint */
  number: number | null;
  last: boolean;
  selected: boolean;
  onMove: (id: string, to: [number, number]) => void;
  onSelect: (id: string) => void;
}) {
  const icon = useMemo(() => {
    // The start and the end are discs, a waypoint is one with its number. A
    // point that only leads the line is a small dot.
    const look =
      index === 0
        ? 'size-6 bg-emerald-600'
        : last
          ? 'size-6 bg-neutral-900'
          : number !== null
            ? 'size-7 bg-amber-400 text-black'
            : 'size-4 bg-white ring-1 ring-rose-600';
    return new DivIcon({
      className: '',
      // Large enough for a finger, the dot in its middle
      iconSize: [36, 36],
      html: `<span class="flex size-9 items-center justify-center"><span class="flex items-center justify-center rounded-full border-2 text-xs font-bold shadow-md ${look} ${
        selected ? 'border-blue-600 ring-2 ring-blue-600' : 'border-white'
      }">${number ?? ''}</span></span>`,
    });
  }, [index, last, number, selected]);
  const marker = useRef<LeafletMarker>(null);
  const title = pointLabel(point, index, last, number);
  // react-leaflet takes the title only once, but a finish becomes a point in
  // between, and a point a waypoint; a new icon takes it from the options
  useEffect(() => {
    if (!marker.current) return;
    marker.current.options.title = title;
    marker.current.getElement()?.setAttribute('title', title);
  }, [title, icon]);
  return (
    <Marker
      ref={marker}
      position={point.latlng}
      icon={icon}
      draggable
      title={title}
      zIndexOffset={selected ? 1000 : number !== null ? 500 : 0}
      eventHandlers={{
        click: () => onSelect(point.id),
        dragend: ({ target }) => {
          const { lat, lng } = target.getLatLng();
          onMove(point.id, [lat, lng]);
        },
      }}
    />
  );
}

/** Taps, the view kept for the next time, and the size of the container */
function MapHabits({
  here,
  onAdd,
}: {
  here: [number, number] | null;
  onAdd: (at: [number, number]) => void;
}) {
  const map = useMap();
  useMapEvents({
    click: ({ latlng, originalEvent }) => {
      DomEvent.stop(originalEvent);
      const { lat, lng } = latlng.wrap();
      onAdd([lat, lng]);
    },
    moveend: () => {
      const { lat, lng } = map.getCenter();
      try {
        localStorage.setItem(
          VIEW,
          JSON.stringify({ center: [lat, lng], zoom: map.getZoom() }),
        );
      } catch {
        // Storage refused: the next time starts wide again
      }
    },
  });
  useEffect(() => {
    if (here) map.setView(here, Math.max(map.getZoom(), 14));
  }, [map, here]);
  useEffect(() => {
    // Leaflet measures itself once; the panel beside it grows
    const observer = new ResizeObserver(() =>
      map.invalidateSize({ pan: false }),
    );
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}
