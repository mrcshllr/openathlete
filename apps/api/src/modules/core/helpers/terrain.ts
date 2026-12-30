import { inflateSync } from 'node:zlib';

/** Heights in metres, row by row from the north-west */
export interface HeightGrid {
  side: number;
  heights: Float32Array;
}

const PNG_SIGNATURE = '89504e470d0a1a0a';
/** Larger than any height tile: a broken header must not take the memory */
const MAX_SIDE = 2048;

/**
 * The heights of a tile of the map packages, a square 8-bit RGB PNG in
 * Terrarium coding (https://github.com/tilezen/joerd/blob/master/docs/formats.md).
 * The packages hold no other kind (selfhost/karten/build.py), so this reads no
 * other either.
 */
export function readHeightPicture(png: Buffer): HeightGrid {
  if (png.length < 33 || png.toString('hex', 0, 8) !== PNG_SIGNATURE)
    throw new Error('Not a PNG');
  const side = png.readUInt32BE(16);
  const kind = [...png.subarray(24, 29)].join(' ');
  if (!side || side > MAX_SIDE || png.readUInt32BE(20) !== side)
    throw new Error('Not a square height picture');
  if (kind !== '8 2 0 0 0') throw new Error(`Unknown kind of PNG: ${kind}`);
  const parts: Buffer[] = [];
  for (let at = 8; at + 12 <= png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    if (type === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + length));
    if (type === 'IEND') break;
    at += 12 + length;
  }
  const row = side * 3;
  const size = side * (row + 1);
  const data = inflateSync(Buffer.concat(parts), { maxOutputLength: size });
  if (data.length !== size) throw new Error('PNG cut short');

  const heights = new Float32Array(side * side);
  const before = new Uint8Array(row);
  const line = new Uint8Array(row);
  for (let y = 0; y < side; y++) {
    const start = y * (row + 1);
    unfilter(data[start], data, start + 1, before, line);
    for (let x = 0; x < side; x++)
      heights[y * side + x] =
        line[x * 3] * 256 + line[x * 3 + 1] + line[x * 3 + 2] / 256 - 32768;
    before.set(line);
  }
  return { side, heights };
}

/** One line of a PNG from its differences to the pixels before and above */
function unfilter(
  filter: number,
  data: Buffer,
  start: number,
  above: Uint8Array,
  line: Uint8Array,
) {
  if (filter > 4) throw new Error(`Unknown PNG filter ${filter}`);
  for (let i = 0; i < line.length; i++) {
    const a = i >= 3 ? line[i - 3] : 0;
    const b = above[i];
    const c = i >= 3 ? above[i - 3] : 0;
    let guess = 0;
    if (filter === 1) guess = a;
    else if (filter === 2) guess = b;
    else if (filter === 3) guess = (a + b) >> 1;
    else if (filter === 4) {
      const toA = Math.abs(b - c);
      const toB = Math.abs(a - c);
      const toC = Math.abs(a + b - 2 * c);
      guess = toA <= toB && toA <= toC ? a : toB <= toC ? b : c;
    }
    line[i] = data[start + i] + guess;
  }
}

/** The height of a pixel, counted through all tiles; NaN where there is none */
export type HeightAt = (x: number, y: number) => number;

/**
 * Degrees of the steepest pixel around a place, by Horn from the eight heights
 * around each, as on the watch (Slope.swift). Null where the heights are
 * missing.
 *
 * - x, y: the place in pixels
 * - metres: between two pixels
 */
export function steepestAround(
  height: HeightAt,
  { x, y }: { x: number; y: number },
  metres: number,
  reach: number,
): number | null {
  if (Number.isNaN(height(Math.floor(x), Math.floor(y)))) return null;
  const radius = reach / metres;
  let steepest: number | null = null;
  for (let row = Math.floor(y - radius); row <= y + radius; row++)
    for (let column = Math.floor(x - radius); column <= x + radius; column++) {
      if (Math.hypot(column + 0.5 - x, row + 0.5 - y) > radius) continue;
      const at = (dx: number, dy: number) => height(column + dx, row + dy);
      const east =
        at(1, -1) +
        2 * at(1, 0) +
        at(1, 1) -
        at(-1, -1) -
        2 * at(-1, 0) -
        at(-1, 1);
      const south =
        at(-1, 1) +
        2 * at(0, 1) +
        at(1, 1) -
        at(-1, -1) -
        2 * at(0, -1) -
        at(1, -1);
      const slope =
        (Math.atan(Math.hypot(east, south) / (8 * metres)) * 180) / Math.PI;
      // At the end of the data no slope can be told
      if (!Number.isNaN(slope)) steepest = Math.max(steepest ?? 0, slope);
    }
  return steepest;
}
