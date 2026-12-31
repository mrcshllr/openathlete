/** GeoJSON. How the file is laid out is in ski-runs-credits.md */
export interface SkiRun {
  type: 'Feature';
  properties: {
    /** 0 piste, 1 cross-country, 2 ski route */
    use: number;
    /** 0 unknown, 1 blue, 2 red, 3 black, 4 freeride */
    difficulty: number;
  };
  geometry: { type: 'LineString'; coordinates: [number, number][] };
}

/** The zoom of the tiles the runs are filed under */
export const SKI_ZOOM = 9;
const HEAD = 8;
const ENTRY = 12;

export function decodeRuns(bytes: Uint8Array): SkiRun[] {
  const runs: SkiRun[] = [];
  let at = 0;
  const number = () => {
    let value = 0;
    let factor = 1;
    let byte: number;
    do {
      byte = bytes[at++];
      value += (byte & 127) * factor;
      factor *= 128;
    } while (byte > 127);
    return value % 2 ? -(value + 1) / 2 : value / 2;
  };
  while (at < bytes.length) {
    const kind = bytes[at++];
    const count = number();
    const coordinates: [number, number][] = [];
    let x = 0;
    let y = 0;
    for (let i = 0; i < count; i++) {
      x += number();
      y += number();
      coordinates.push([x / 1e5, y / 1e5]);
    }
    runs.push({
      type: 'Feature',
      properties: { use: kind & 3, difficulty: kind >> 2 },
      geometry: { type: 'LineString', coordinates },
    });
  }
  return runs;
}

type Read = (start: number, length: number) => Promise<Uint8Array>;

/**
 * Reads parts of a file of 8 MB. A server that ignores the range sends all
 * of it, which is then kept for the next parts.
 */
export function rangeReader(url: string): Read {
  let whole: Promise<Uint8Array> | undefined;
  return async (start, length) => {
    if (whole) return (await whole).subarray(start, start + length);
    const response = await fetch(url, {
      headers: { Range: `bytes=${start}-${start + length - 1}` },
    });
    if (!response.ok) throw new Error(`Ski runs: ${response.status}`);
    const bytes = response.arrayBuffer().then((data) => new Uint8Array(data));
    if (response.status === 206) return bytes;
    whole = bytes;
    return (await bytes).subarray(start, start + length);
  };
}

const keyOf = (x: number, y: number) => `${x}/${y}`;

/** The runs by tile, each tile read once */
export class SkiRuns {
  private index: Promise<Map<string, [number, number]>> | undefined;
  private readonly tiles = new Map<string, Promise<SkiRun[]>>();

  constructor(private readonly read: Read) {}

  private async readIndex() {
    const head = await this.read(0, HEAD);
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    if (view.getUint32(0) !== 0x534b4931) throw new Error('Not the ski runs');
    const count = view.getUint32(4, true);
    const bytes = await this.read(HEAD, count * ENTRY);
    const entries = new DataView(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    );
    const index = new Map<string, [number, number]>();
    for (let at = 0; at < count * ENTRY; at += ENTRY)
      index.set(
        keyOf(entries.getUint16(at, true), entries.getUint16(at + 2, true)),
        [entries.getUint32(at + 4, true), entries.getUint32(at + 8, true)],
      );
    return index;
  }

  tile(x: number, y: number): Promise<SkiRun[]> {
    const key = keyOf(x, y);
    let tile = this.tiles.get(key);
    if (!tile) {
      this.index ??= this.readIndex();
      tile = this.index.then(async (index) => {
        const entry = index.get(key);
        return entry ? decodeRuns(await this.read(...entry)) : [];
      });
      this.tiles.set(key, tile);
      // Tried again the next time, not remembered as empty
      tile.catch(() => {
        this.tiles.delete(key);
        this.index = undefined;
      });
    }
    return tile;
  }

  /** Those in sight, with a tile more on each side: a run is filed by its middle */
  async within(box: {
    west: number;
    south: number;
    east: number;
    north: number;
  }): Promise<SkiRun[]> {
    const size = 2 ** SKI_ZOOM;
    const column = (lng: number) => Math.floor(((lng + 180) / 360) * size);
    const row = (lat: number) =>
      Math.floor(
        ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) *
          size,
      );
    const wanted: Promise<SkiRun[]>[] = [];
    for (let x = column(box.west) - 1; x <= column(box.east) + 1; x++)
      for (let y = row(box.north) - 1; y <= row(box.south) + 1; y++)
        if (x >= 0 && y >= 0 && x < size && y < size)
          wanted.push(this.tile(x, y));
    return (await Promise.all(wanted)).flat();
  }
}
