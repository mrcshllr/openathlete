import type { AvalanchePart } from './avalanche-report';
import { AVALANCHE_MAX_ZOOM } from './avalanche-tile-url';
import { encodeTile, readHeightTile } from './slope-tiles';

const EQUATOR = 40_075_016;
/** The heights always come from here, about 13 m apart, as on the watch */
const HEIGHT_ZOOM = 12;
export const TILE = 512;
/** Along a tile: the border of a region is not finer than that */
const CELLS = 64;
const LIMIT = Math.tan((30 * Math.PI) / 180) ** 2;

type Color = [number, number, number, number];
const alpha = (share: number) => Math.round(share * 255);
/** Named by the bulletin, today: a line and the gap between two */
const RED: [Color, Color] = [
  [0xc1, 0x12, 0x1f, alpha(0.85)],
  [0xc1, 0x12, 0x1f, alpha(0.28)],
];
/** The same of a bulletin that is over */
const GREY: [Color, Color] = [
  [0x33, 0x36, 0x3b, alpha(0.85)],
  [0x33, 0x36, 0x3b, alpha(0.25)],
];
/** Steep, but not named: not safe either */
const STEEP: Color = [0xf5, 0xc2, 0x42, alpha(0.4)];

/** Heights with the rise to the east and to the south, metre per metre */
export interface Ground {
  size: number;
  heights: Float32Array;
  east: Float32Array;
  south: Float32Array;
}

const latitudeOf = (zoom: number, y: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** zoom))) * 180) / Math.PI;

/** By Horn, from the eight heights around: a single wrong one makes no slope */
export function groundOf(
  input: Uint8ClampedArray,
  size: number,
  zoom: number,
  y: number,
): Ground {
  const heights = new Float32Array(size * size);
  for (let i = 0; i < heights.length; i++)
    heights[i] =
      input[i * 4] * 256 + input[i * 4 + 1] + input[i * 4 + 2] / 256 - 32768;
  const metres =
    (EQUATOR * Math.cos((latitudeOf(zoom, y + 0.5) * Math.PI) / 180)) /
    2 ** zoom /
    size;
  const east = new Float32Array(size * size);
  const south = new Float32Array(size * size);
  for (let row = 0; row < size; row++) {
    // Beyond the tile, its edge goes on
    const up = Math.max(0, row - 1);
    const down = Math.min(size - 1, row + 1);
    for (let column = 0; column < size; column++) {
      const left = Math.max(0, column - 1);
      const right = Math.min(size - 1, column + 1);
      const nw = heights[up * size + left];
      const ne = heights[up * size + right];
      const sw = heights[down * size + left];
      const se = heights[down * size + right];
      const i = row * size + column;
      east[i] =
        (ne +
          2 * heights[row * size + right] +
          se -
          nw -
          2 * heights[row * size + left] -
          sw) /
        (4 * (right - left) * metres);
      south[i] =
        (sw +
          2 * heights[down * size + column] +
          se -
          nw -
          2 * heights[up * size + column] -
          ne) /
        (4 * (down - up) * metres);
    }
  }
  return { size, heights, east, south };
}

/** 0 is north, 1 north-east …: where the slope falls to */
export function sectorOf(east: number, south: number): number {
  const degrees = (Math.atan2(-east, south) * 180) / Math.PI;
  return (Math.round(degrees / 45) + 8) % 8;
}

/** The part each cell of a tile belongs to; null where nothing may be drawn */
function ownersOf(
  parts: AvalanchePart[],
  zoom: number,
  x: number,
  y: number,
): (AvalanchePart | null)[] | null {
  const longitude = (at: number) => (at / 2 ** zoom) * 360 - 180;
  const near = parts.filter(({ shape }) =>
    shape.touches([
      longitude(x),
      latitudeOf(zoom, y + 1),
      longitude(x + 1),
      latitudeOf(zoom, y),
    ]),
  );
  if (!near.length) return null;
  return Array.from({ length: CELLS * CELLS }, (_, i) => {
    const row = Math.floor(i / CELLS);
    const place = [
      latitudeOf(zoom, y + (row + 0.5) / CELLS),
      longitude(x + ((i % CELLS) + 0.5) / CELLS),
    ] as const;
    return near.find(({ shape }) => shape.contains(place)) ?? null;
  });
}

/**
 * A tile: slopes from 30° pale, and hatched where a problem of the bulletin
 * names the height and the aspect. Null when no region reaches into it.
 * - ground: the heights at a column and row of the tiles of HEIGHT_ZOOM
 */
export async function avalanchePixels(
  parts: AvalanchePart[],
  zoom: number,
  x: number,
  y: number,
  ground: (x: number, y: number) => Promise<Ground>,
): Promise<Uint8ClampedArray<ArrayBuffer> | null> {
  const owners = ownersOf(parts, zoom, x, y);
  if (!owners) return null;
  const output = new Uint8ClampedArray(TILE * TILE * 4);
  // Zoomed out several tiles of heights lie in this one, closer up a part of one
  const across = Math.max(1, 2 ** (HEIGHT_ZOOM - zoom));
  const share = Math.max(1, 2 ** (zoom - HEIGHT_ZOOM));
  const pixels = TILE / across;
  const grounds = await Promise.all(
    Array.from({ length: across * across }, (_, i) =>
      ground(
        Math.floor((x * across) / share) + (i % across),
        Math.floor((y * across) / share) + Math.floor(i / across),
      ),
    ),
  );
  grounds.forEach((heights, i) =>
    paint(output, owners, heights, {
      left: (i % across) * pixels,
      top: Math.floor(i / across) * pixels,
      pixels,
      column: ((x % share) / share) * heights.size,
      row: ((y % share) / share) * heights.size,
      side: heights.size / share,
    }),
  );
  return output;
}

function paint(
  output: Uint8ClampedArray,
  owners: (AvalanchePart | null)[],
  { size, heights, east, south }: Ground,
  part: {
    left: number;
    top: number;
    pixels: number;
    column: number;
    row: number;
    side: number;
  },
) {
  // Between which two values each pixel lies: the slope is interpolated, not
  // the colours
  const places = (from: number) =>
    Array.from({ length: part.pixels }, (_, pixel) => {
      const place = from + ((pixel + 0.5) * part.side) / part.pixels - 0.5;
      const low = Math.min(size - 1, Math.max(0, Math.floor(place)));
      const high = Math.min(size - 1, low + 1);
      return { low, high, share: Math.min(1, Math.max(0, place - low)) };
    });
  const columns = places(part.column);
  const rows = places(part.row);
  for (let j = 0; j < part.pixels; j++) {
    const top = part.top + j;
    const ownerRow = Math.floor((top * CELLS) / TILE) * CELLS;
    const row = rows[j];
    for (let i = 0; i < part.pixels; i++) {
      const left = part.left + i;
      const owner = owners[ownerRow + Math.floor((left * CELLS) / TILE)];
      if (!owner) continue;
      const column = columns[i];
      const at = (values: Float32Array) => {
        const upper =
          values[row.low * size + column.low] * (1 - column.share) +
          values[row.low * size + column.high] * column.share;
        const lower =
          values[row.high * size + column.low] * (1 - column.share) +
          values[row.high * size + column.high] * column.share;
        return upper * (1 - row.share) + lower * row.share;
      };
      const [toEast, toSouth] = [at(east), at(south)];
      if (toEast * toEast + toSouth * toSouth < LIMIT) continue;
      const height = at(heights);
      const sector = sectorOf(toEast, toSouth);
      const isNamed = owner.dangers.some(
        ({ lower, upper, sectors }) =>
          height >= lower && height <= upper && sectors[sector],
      );
      // The width of a tile is a multiple of 16: the lines go on in the next
      const isLine = (left + top) % 16 < 7;
      const color = !isNamed
        ? STEEP
        : (owner.isOld ? GREY : RED)[isLine ? 0 : 1];
      output.set(color, (top * TILE + left) * 4);
    }
  }
}

const kept = new Map<number, AvalanchePart[]>();
let lastKey = 0;

/** Under a key of its own, so that MapLibre does not reuse the tiles before */
export function keepSlopes(parts: AvalanchePart[]): number {
  kept.set(++lastKey, parts);
  return lastKey;
}
export const forgetSlopes = (key: number) => void kept.delete(key);

/** A few tiles of heights: closer up many tiles need the same one */
const grounds = new Map<string, Promise<Ground>>();
const MAX_GROUNDS = 16;

function loadGround(x: number, y: number): Promise<Ground> {
  const url = `https://tiles.mapterhorn.com/${HEIGHT_ZOOM}/${x}/${y}.webp`;
  const known = grounds.get(url);
  grounds.delete(url);
  const loaded =
    known ??
    readHeightTile(url).then(({ input, size }) =>
      groundOf(input, size, HEIGHT_ZOOM, y),
    );
  grounds.set(url, loaded);
  if (!known) loaded.catch(() => grounds.delete(url));
  if (grounds.size > MAX_GROUNDS) grounds.delete(grounds.keys().next().value!);
  return loaded;
}

let empty: Promise<ArrayBuffer> | undefined;

/** `avalanche://key/z/x/y`, the key from keepSlopes */
export async function loadAvalancheTile({
  url,
}: {
  url: string;
}): Promise<{ data: ArrayBuffer }> {
  const [key, zoom, x, y] = url.split('/').slice(-4).map(Number);
  const parts = kept.get(key) ?? [];
  const pixels =
    zoom <= AVALANCHE_MAX_ZOOM
      ? await avalanchePixels(parts, zoom, x, y, loadGround)
      : null;
  if (pixels) return { data: await encodeTile(pixels, TILE) };
  empty ??= encodeTile(new Uint8ClampedArray(4), 1);
  // MapLibre may hand the bytes to a worker, which takes them away
  return { data: (await empty).slice(0) };
}
