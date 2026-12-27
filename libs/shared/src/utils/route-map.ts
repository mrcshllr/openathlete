/**
 * The tiles of a route's offline map: those of the usual web grid (Web
 * Mercator) within a corridor along the route. The server builds the map
 * from them, and the app says beforehand how large it will be.
 */

/** Zoom levels of a map; the fine one adds the closest, three times the size */
export const ROUTE_MAP_ZOOMS = {
  normal: [12, 13, 14, 15, 16],
  fine: [12, 13, 14, 15, 16, 17],
} as const;
export type RouteMapDetail = keyof typeof ROUTE_MAP_ZOOMS;

/** Metres on each side of the route a map can cover */
export const ROUTE_MAP_WIDTHS = [500, 1000, 2000, 5000] as const;

/**
 * More tiles than this is an area, not a route: it would take the public map
 * servers an hour and a watch several hundred megabytes.
 */
export const MAX_ROUTE_MAP_TILES = 8000;

/** What a tile weighs on average, measured on 67 of them, to announce a size */
export const ROUTE_MAP_TILE_BYTES = 45_000;

const EQUATOR_M = 40_075_016.686;
/** Columns and rows stay below 2^17 up to zoom 17 */
const GRID = 2 ** 17;

export interface MapTileKey {
  z: number;
  x: number;
  y: number;
}

/** A tile as one number, which JavaScript and PostgreSQL both hold exactly */
export const packTileKey = ({ z, x, y }: MapTileKey): number =>
  (z * GRID + x) * GRID + y;

export const unpackTileKey = (key: number): MapTileKey => ({
  z: Math.floor(key / (GRID * GRID)),
  x: Math.floor(key / GRID) % GRID,
  y: key % GRID,
});

/** 0 to 1 across the world, in the projection of the tiles */
const project = ([latitude, longitude]: [number, number]) => {
  const radians = (latitude * Math.PI) / 180;
  return {
    x: (longitude + 180) / 360,
    y: (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2,
  };
};

/**
 * The packed tiles within `width` metres of a route, the far zoom levels
 * first and each level from north to south: a map cut short on its way to
 * the watch is then coarse, not missing.
 *
 * `limit` stops the count early: one tile more than it tells "too many".
 */
export function routeMapTiles(
  latlng: [number, number][],
  width: number,
  detail: RouteMapDetail,
  limit = Infinity,
): number[] {
  const tiles: number[] = [];
  for (const z of ROUTE_MAP_ZOOMS[detail]) {
    const count = 2 ** z;
    const level = new Set<number>();
    for (const at of latlng) {
      const { x, y } = project(at);
      const reach = width / (EQUATOR_M * Math.cos((at[0] * Math.PI) / 180));
      const column = (value: number) =>
        Math.min(count - 1, Math.max(0, Math.floor(value * count)));
      for (let row = column(y - reach); row <= column(y + reach); row++) {
        // How far the circle around the point reaches in this row
        const nearest = Math.min(Math.max(y, row / count), (row + 1) / count);
        const half = Math.sqrt(Math.max(0, reach ** 2 - (nearest - y) ** 2));
        for (let col = column(x - half); col <= column(x + half); col++) {
          level.add(row * GRID + col);
        }
      }
      if (tiles.length + level.size > limit) break;
    }
    for (const key of [...level].sort((a, b) => a - b)) {
      tiles.push(packTileKey({ z, x: key % GRID, y: Math.floor(key / GRID) }));
    }
    if (tiles.length > limit) break;
  }
  return tiles;
}
