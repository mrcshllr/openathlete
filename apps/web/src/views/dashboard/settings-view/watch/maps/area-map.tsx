import { m } from '@/paraglide/messages';
import { DivIcon, LatLngBounds, type LatLngBoundsExpression } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  Rectangle,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';

import { MapBounds } from '@openathlete/shared';

import {
  CORNERS,
  Position,
  centerOf,
  cornerOf,
  dragCorner,
  moveBounds,
} from './area-bounds';

const COLOR = '#1d4ed8';
const FRAME = { color: COLOR, weight: 3, fill: false };

const leafletBounds = ([west, south, east, north]: MapBounds) =>
  new LatLngBounds([south, west], [north, east]);

/** The strip is drawn as wide as it is on the ground */
function Strip({ line, width }: { line: Position[]; width: number }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const latitude = line[0]?.[0] ?? 0;
  const metresPerPixel =
    (40_075_016.686 * Math.cos((latitude * Math.PI) / 180)) / (256 * 2 ** zoom);
  return (
    <>
      <Polyline
        positions={line}
        interactive={false}
        pathOptions={{
          color: COLOR,
          opacity: 0.25,
          weight: Math.max(8, (2 * width) / metresPerPixel),
          lineCap: 'round',
          lineJoin: 'round',
        }}
      />
      <Polyline
        positions={line}
        interactive={false}
        pathOptions={{ color: COLOR, weight: 4 }}
      />
    </>
  );
}

/** Large enough for a finger, what is seen of it in the middle */
const handle = (look: string) =>
  new DivIcon({
    className: '',
    iconSize: [44, 44],
    html: `<span class="flex size-11 items-center justify-center"><span class="flex items-center justify-center rounded-full border-2 border-white bg-blue-700 text-white shadow-md ${look}"></span></span>`,
  });
const CORNER_ICON = handle('size-5');
const MOVE_ICON = new DivIcon({
  className: '',
  iconSize: [44, 44],
  html: '<span class="flex size-11 items-center justify-center rounded-full border-2 border-white bg-blue-700 text-white shadow-md"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/></svg></span>',
});

const STEPS: Record<string, [number, number]> = {
  ArrowUp: [1, 0],
  ArrowDown: [-1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

/** A point that is dragged, or moved with the arrow keys */
function Handle({
  at,
  icon,
  title,
  onMove,
}: {
  at: Position;
  icon: DivIcon;
  title: string;
  onMove: (to: Position) => void;
}) {
  const map = useMap();
  return (
    <Marker
      position={at}
      icon={icon}
      draggable
      title={title}
      alt={title}
      eventHandlers={{
        drag: ({ target }) => {
          const { lat, lng } = target.getLatLng();
          onMove([lat, lng]);
        },
        // Dragged past a limit, it goes back to the corner
        dragend: ({ target }) => target.setLatLng(at),
        keydown: ({ originalEvent }) => {
          const step = STEPS[originalEvent.key];
          if (!step) return;
          originalEvent.preventDefault();
          const height =
            map.getBounds().getNorth() - map.getBounds().getSouth();
          onMove([
            at[0] + (step[0] * height) / 50,
            at[1] + (step[1] * height) / 30,
          ]);
        },
      }}
    />
  );
}

/** Shows what is chosen when it changes from outside, not while it is drawn */
function Follow({ bounds }: { bounds: LatLngBoundsExpression | null }) {
  const map = useMap();
  const first = useRef(true);
  useEffect(() => {
    if (bounds && !first.current) map.fitBounds(bounds, { padding: [40, 40] });
    first.current = false;
  }, [map, bounds]);
  useEffect(() => {
    // Leaflet measures itself once, perhaps before the page has its width
    const observer = new ResizeObserver(() =>
      map.invalidateSize({ pan: false }),
    );
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

function HereButton({ onPick }: { onPick: (at: Position) => void }) {
  const map = useMap();
  return (
    <button
      type="button"
      className="absolute bottom-6 left-1/2 z-[1000] h-9 -translate-x-1/2 rounded-full border bg-background px-4 text-sm font-medium whitespace-nowrap shadow-md"
      onClick={() => {
        const { lat, lng } = map.getCenter().wrap();
        onPick([lat, lng]);
      }}
    >
      {m.watch_map_here()}
    </button>
  );
}

/** Whether the rectangle can still be seen on the map */
function useOutOfSight(bounds: MapBounds | null): boolean {
  const map = useMap();
  const [, look] = useState(0);
  useMapEvents({ moveend: () => look((count) => count + 1) });
  return bounds !== null && !map.getBounds().intersects(leafletBounds(bounds));
}

function EditableRectangle({
  bounds,
  onChange,
}: {
  bounds: MapBounds;
  onChange: (bounds: MapBounds) => void;
}) {
  const away = useOutOfSight(bounds);
  return (
    <>
      <Rectangle
        bounds={leafletBounds(bounds)}
        interactive={false}
        pathOptions={FRAME}
      />
      <Handle
        at={centerOf(bounds)}
        icon={MOVE_ICON}
        title={m.watch_map_move()}
        onMove={(to) => onChange(moveBounds(bounds, to))}
      />
      {CORNERS.map((corner) => (
        <Handle
          key={corner}
          at={cornerOf(bounds, corner)}
          icon={CORNER_ICON}
          title={m.watch_map_corner({ number: corner + 1 })}
          onMove={(to) => onChange(dragCorner(bounds, corner, to))}
        />
      ))}
      {away && <HereButton onPick={(at) => onChange(moveBounds(bounds, at))} />}
    </>
  );
}

/** All of the world but the rectangle */
const outside = ([west, south, east, north]: MapBounds): Position[][] => [
  [
    [85, -180],
    [85, 180],
    [-85, 180],
    [-85, -180],
  ],
  [
    [north, west],
    [north, east],
    [south, east],
    [south, west],
  ],
];

export default function AreaMap({
  bounds,
  strip,
  coverage,
  focus,
  onChange,
}: {
  /** The rectangle, or what encloses the strip */
  bounds: MapBounds | null;
  strip?: { line: Position[]; width: number } | null;
  /** Where there are maps, drawn dashed */
  coverage?: MapBounds[];
  /** Shown whenever it is another object */
  focus: MapBounds;
  /** Left out, the map only shows the area */
  onChange?: (bounds: MapBounds) => void;
}) {
  const view = useMemo(() => leafletBounds(focus), [focus]);
  return (
    <MapContainer
      bounds={view}
      boundsOptions={{ padding: [40, 40] }}
      maxZoom={16}
      scrollWheelZoom={Boolean(onChange)}
      dragging={Boolean(onChange)}
      doubleClickZoom={Boolean(onChange)}
      touchZoom={Boolean(onChange)}
      zoomControl={Boolean(onChange)}
      // Leaflet stacks its panes up to z-index 1000: without a stacking
      // context of its own the map covers the sticky headers
      className="stat-map isolate size-full max-md:[&_.leaflet-control-zoom]:hidden"
      zoomAnimation={false}
    >
      <TileLayer
        url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)'
        maxNativeZoom={16}
        maxZoom={16}
      />
      <Follow bounds={view} />
      {coverage?.map((region) => (
        <Rectangle
          key={region.join()}
          bounds={leafletBounds(region)}
          interactive={false}
          pathOptions={{
            color: '#475569',
            weight: 2,
            dashArray: '6 8',
            fill: false,
          }}
        />
      ))}
      {strip ? (
        <Strip line={strip.line} width={strip.width} />
      ) : (
        bounds && (
          <>
            <Polygon
              positions={outside(bounds)}
              interactive={false}
              pathOptions={{
                stroke: false,
                fillColor: '#0f172a',
                fillOpacity: 0.3,
              }}
            />
            {onChange ? (
              <EditableRectangle bounds={bounds} onChange={onChange} />
            ) : (
              <Rectangle
                bounds={leafletBounds(bounds)}
                interactive={false}
                pathOptions={FRAME}
              />
            )}
          </>
        )
      )}
    </MapContainer>
  );
}
