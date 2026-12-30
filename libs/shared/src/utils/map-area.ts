import { MapTileKey } from './route-map';

/**
 * The tiles of a map area on the watch: whole tiles of the vector map and of
 * the heights, within a rectangle or a strip along a route. The server cuts
 * them out of the packages, and the app says beforehand about how much that
 * will be.
 */

/** [west, south, east, north] in degrees */
export type MapBounds = [number, number, number, number];

/**
 * What the watch draws from. Further out it needs nothing: its map starts at
 * zoom 12. Closer, it draws the last level larger.
 */
export const MAP_AREA_ZOOMS = { map: [12, 13, 14], height: [12] } as const;
export type MapAreaPart = keyof typeof MAP_AREA_ZOOMS;

/** Kilometres a side of a rectangle can have */
export const MAX_MAP_AREA_KM = 60;
/** Tiles of zoom 14: a little more than a rectangle of the largest size */
export const MAX_MAP_AREA_TILES = 1600;

/** Measured around Garmisch, where the map is dense, on 20 and 60 km */
const TILE_BYTES = {
  /** Of a tile of zoom 14, with its share of the levels above */
  map: 23_000,
  height: 215_000,
};

const EQUATOR_M = 40_075_016.686;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** 0 to 1 across the world, in the projection of the tiles */
const project = ([latitude, longitude]: [number, number]) => ({
  x: (longitude + 180) / 360,
  y: (1 - Math.asinh(Math.tan(toRadians(latitude))) / Math.PI) / 2,
});

export type MapAreaShape =
  | { bbox: MapBounds }
  | {
      /** A route's samples, every 25 m, and the metres on each side of it */
      line: [number, number][];
      width: number;
    };

/** The tiles of one zoom within the area, row by row */
export function mapAreaTiles(shape: MapAreaShape, z: number): MapTileKey[] {
  const count = 2 ** z;
  const column = (value: number) =>
    Math.min(count - 1, Math.max(0, Math.floor(value * count)));
  const rows = new Map<number, Set<number>>();
  const add = (y: number, from: number, to: number) => {
    const row = rows.get(y) ?? new Set<number>();
    for (let x = from; x <= to; x++) row.add(x);
    rows.set(y, row);
  };
  if ('bbox' in shape) {
    const [west, south, east, north] = shape.bbox;
    const from = project([north, west]);
    const to = project([south, east]);
    for (let y = column(from.y); y <= column(to.y); y++)
      add(y, column(from.x), column(to.x));
  } else {
    for (const at of shape.line) {
      const { x, y } = project(at);
      const reach = shape.width / (EQUATOR_M * Math.cos(toRadians(at[0])));
      for (let row = column(y - reach); row <= column(y + reach); row++) {
        // How far the circle around the point reaches in this row
        const nearest = Math.min(Math.max(y, row / count), (row + 1) / count);
        const half = Math.sqrt(Math.max(0, reach ** 2 - (nearest - y) ** 2));
        add(row, column(x - half), column(x + half));
      }
    }
  }
  return [...rows]
    .sort(([a], [b]) => a - b)
    .flatMap(([y, row]) =>
      [...row].sort((a, b) => a - b).map((x) => ({ z, x, y })),
    );
}

/** About how much an area takes on the watch, and its tiles of zoom 14 */
export function mapAreaEstimate(shape: MapAreaShape): {
  tiles: number;
  bytes: number;
} {
  const tiles = mapAreaTiles(shape, 14).length;
  const heights = mapAreaTiles(shape, 12).length;
  return {
    tiles,
    bytes: tiles * TILE_BYTES.map + heights * TILE_BYTES.height,
  };
}

/** Kilometres from west to east and from south to north */
export function mapBoundsSize([west, south, east, north]: MapBounds): {
  width: number;
  height: number;
} {
  const degree = EQUATOR_M / 360 / 1000;
  return {
    width: (east - west) * degree * Math.cos(toRadians((south + north) / 2)),
    height: (north - south) * degree,
  };
}

/** What encloses a strip along a route */
export function mapBoundsAlong(
  line: [number, number][],
  width: number,
): MapBounds {
  let [west, south, east, north] = [180, 90, -180, -90];
  for (const [latitude, longitude] of line) {
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }
  const degrees = (width * 360) / EQUATOR_M;
  const across =
    degrees / Math.cos(toRadians(Math.max(Math.abs(south), Math.abs(north))));
  return [west - across, south - degrees, east + across, north + degrees];
}

export const mapBoundsContain = (outer: MapBounds, inner: MapBounds) =>
  outer[0] <= inner[0] &&
  outer[1] <= inner[1] &&
  outer[2] >= inner[2] &&
  outer[3] >= inner[3];

export const mapBoundsOverlap = (a: MapBounds, b: MapBounds) =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
