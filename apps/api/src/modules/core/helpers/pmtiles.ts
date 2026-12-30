import { gunzipSync, gzipSync } from 'node:zlib';

import { MapTileKey } from '@openathlete/shared';

/**
 * PMTiles version 3 (https://docs.protomaps.com/pmtiles/): all tiles of a
 * region in one file behind a directory. Here to cut a small package out of a
 * large one: the tiles are copied as they are.
 */

export const PMTILES_HEADER_BYTES = 127;

interface Span {
  offset: number;
  length: number;
}

export interface PmtilesEntry extends Span {
  id: number;
  /** How many tiles in a row share it; 0 leads to another directory */
  run: number;
}

export interface PmtilesHeader {
  root: Span;
  metadata: Span;
  /** Entries count from here */
  leaves: Span;
  data: Span;
  /** Directories and metadata: 1 plain, 2 gzip */
  internalCompression: number;
  tileCompression: number;
  /** 1 vector (MVT), 2 PNG, 4 WebP */
  tileType: number;
  minZoom: number;
  maxZoom: number;
}

export class PmtilesError extends Error {}

/** The tile's place on the Hilbert curve through all zooms */
export function pmtilesId({ z, x, y }: MapTileKey): number {
  let id = (4 ** z - 1) / 3;
  for (let side = 2 ** (z - 1); side >= 1; side /= 2) {
    const right = x & side ? 1 : 0;
    const down = y & side ? 1 : 0;
    id += side * side * ((3 * right) ^ down);
    if (!down) {
      if (right) {
        x = side - 1 - (x & (side - 1));
        y = side - 1 - (y & (side - 1));
      }
      [x, y] = [y, x];
    }
  }
  return id;
}

export function readPmtilesHeader(bytes: Buffer): PmtilesHeader {
  if (
    bytes.length < PMTILES_HEADER_BYTES ||
    bytes.toString('latin1', 0, 7) !== 'PMTiles' ||
    bytes[7] !== 3
  )
    throw new PmtilesError('Not a PMTiles 3 file');
  const span = (at: number): Span => ({
    offset: Number(bytes.readBigUInt64LE(at)),
    length: Number(bytes.readBigUInt64LE(at + 8)),
  });
  const internalCompression = bytes[97];
  if (internalCompression !== 1 && internalCompression !== 2)
    throw new PmtilesError(`Unknown compression ${internalCompression}`);
  return {
    root: span(8),
    metadata: span(24),
    leaves: span(40),
    data: span(56),
    internalCompression,
    tileCompression: bytes[98],
    tileType: bytes[99],
    minZoom: bytes[100],
    maxZoom: bytes[101],
  };
}

export function readPmtilesDirectory(
  bytes: Buffer,
  compression: number,
): PmtilesEntry[] {
  const data = compression === 2 ? gunzipSync(bytes) : bytes;
  let at = 0;
  const varint = () => {
    let value = 0;
    for (let factor = 1; ; factor *= 128) {
      if (at >= data.length) throw new PmtilesError('Directory cut short');
      const byte = data[at++];
      value += (byte & 127) * factor;
      if (byte < 128) return value;
    }
  };
  const count = varint();
  if (count > data.length) throw new PmtilesError('Directory cut short');
  const entries: PmtilesEntry[] = [];
  let id = 0;
  for (let i = 0; i < count; i++)
    entries.push({ id: (id += varint()), run: 0, length: 0, offset: 0 });
  for (const entry of entries) entry.run = varint();
  for (const entry of entries) entry.length = varint();
  entries.forEach((entry, i) => {
    const offset = varint();
    // 0: right behind the one before
    entry.offset =
      offset > 0 || i === 0
        ? offset - 1
        : entries[i - 1].offset + entries[i - 1].length;
  });
  return entries;
}

export function writePmtilesDirectory(entries: PmtilesEntry[]): Buffer {
  const bytes: number[] = [];
  const varint = (value: number) => {
    while (value >= 128) {
      bytes.push((value % 128) | 128);
      value = Math.floor(value / 128);
    }
    bytes.push(value);
  };
  varint(entries.length);
  entries.forEach(({ id }, i) => varint(id - (entries[i - 1]?.id ?? 0)));
  for (const { run } of entries) varint(run);
  for (const { length } of entries) varint(length);
  entries.forEach(({ offset }, i) => {
    const before = entries[i - 1];
    varint(before && offset === before.offset + before.length ? 0 : offset + 1);
  });
  return gzipSync(Buffer.from(bytes));
}

/** The entry that holds a tile or leads to it */
export function findPmtilesEntry(
  entries: PmtilesEntry[],
  id: number,
): PmtilesEntry | null {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (entries[middle].id <= id) low = middle + 1;
    else high = middle;
  }
  const entry = entries[low - 1];
  if (!entry) return null;
  return entry.run === 0 || id < entry.id + entry.run ? entry : null;
}

/** What stands before the tiles in a cut package, and what to copy behind */
export interface PmtilesCut {
  head: Buffer;
  /** Of the source, counted from its tiles, in the order to write them */
  spans: Span[];
  bytes: number;
}

/**
 * Lays out a package of some of another one's tiles. Everything before the
 * tiles is known without them, so they can be copied through piece by piece.
 */
export function planPmtilesCut(
  source: PmtilesHeader,
  tiles: PmtilesEntry[],
  {
    bbox: [west, south, east, north],
    zooms,
    metadata,
  }: {
    bbox: [number, number, number, number];
    zooms: readonly number[];
    metadata: unknown;
  },
): PmtilesCut {
  const placed = new Map<number, number>();
  const spans: Span[] = [];
  const entries: PmtilesEntry[] = [];
  let length = 0;
  for (const tile of [...tiles].sort((a, b) => a.id - b.id)) {
    // Tiles that are alike, such as lakes, are stored once
    let offset = placed.get(tile.offset);
    if (offset === undefined) {
      offset = length;
      placed.set(tile.offset, offset);
      spans.push({ offset: tile.offset, length: tile.length });
      length += tile.length;
    }
    const last = entries.at(-1);
    if (last && last.offset === offset && tile.id === last.id + last.run)
      last.run++;
    else entries.push({ id: tile.id, run: 1, length: tile.length, offset });
  }
  const root = writePmtilesDirectory(entries);
  const about = gzipSync(JSON.stringify(metadata));
  const header = Buffer.alloc(PMTILES_HEADER_BYTES);
  header.write('PMTiles', 'latin1');
  header[7] = 3;
  const write = (at: number, offset: number, size: number) => {
    header.writeBigUInt64LE(BigInt(offset), at);
    header.writeBigUInt64LE(BigInt(size), at + 8);
  };
  const behindRoot = PMTILES_HEADER_BYTES + root.length;
  const dataAt = behindRoot + about.length;
  write(8, PMTILES_HEADER_BYTES, root.length);
  write(24, behindRoot, about.length);
  write(40, dataAt, 0);
  write(56, dataAt, length);
  header.writeBigUInt64LE(BigInt(tiles.length), 72);
  header.writeBigUInt64LE(BigInt(entries.length), 80);
  header.writeBigUInt64LE(BigInt(spans.length), 88);
  header[96] = 1; // clustered
  header[97] = 2;
  header[98] = source.tileCompression;
  header[99] = source.tileType;
  header[100] = Math.min(...zooms);
  header[101] = Math.max(...zooms);
  const degrees = (value: number, at: number) =>
    header.writeInt32LE(Math.round(value * 1e7), at);
  degrees(west, 102);
  degrees(south, 106);
  degrees(east, 110);
  degrees(north, 114);
  header[118] = Math.min(...zooms);
  degrees((west + east) / 2, 119);
  degrees((south + north) / 2, 123);
  return {
    head: Buffer.concat([header, root, about]),
    spans,
    bytes: dataAt + length,
  };
}
