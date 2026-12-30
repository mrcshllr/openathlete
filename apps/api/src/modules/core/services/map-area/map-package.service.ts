import { z } from 'zod';

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  ApiEnvSchemaType,
  MapAreaPart,
  MapBounds,
  MapTileKey,
  mapBoundsContain,
  mapBoundsOverlap,
  mapBoundsSchema,
  mapSourceSchema,
} from '@openathlete/shared';

import {
  PMTILES_HEADER_BYTES,
  PmtilesEntry,
  PmtilesError,
  PmtilesHeader,
  findPmtilesEntry,
  pmtilesId,
  readPmtilesDirectory,
  readPmtilesHeader,
} from '../../helpers/pmtiles';

/** Built by GitHub every month, see selfhost/karten */
const PACKAGES_URL =
  'https://github.com/mrcshllr/openathlete/releases/download/karten';
const INDEX = 'alpen.json';
const TIMEOUT_MS = 60_000;
/** The index is asked for whenever somebody opens the maps */
const INDEX_AGE_MS = 10 * 60_000;

const fileSchema = z.object({
  file: z.string().regex(/^[\w.-]+$/),
  bytes: z.number().int().positive(),
});
const indexSchema = z.object({
  format: z.literal(1),
  osm: z.string(),
  packages: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      bbox: mapBoundsSchema,
      map: fileSchema,
      height: fileSchema,
    }),
  ),
  attribution: z.array(mapSourceSchema),
});
export type MapPackageIndex = z.infer<typeof indexSchema>;
export type MapPackage = MapPackageIndex['packages'][number];

/** The packages cannot be reached or changed meanwhile: tried again later */
export class MapPackageError extends Error {}

/** Reads the map packages, which lie on a web server, by ranges */
@Injectable()
export class MapPackageService {
  private readonly logger = new Logger(MapPackageService.name);
  private readonly url: string;
  private known: { index: MapPackageIndex; at: number } | null = null;

  constructor(config: ConfigService<ApiEnvSchemaType, true>) {
    this.url = (
      config.get('MAP_PACKAGES_URL', { infer: true }) ?? PACKAGES_URL
    ).replace(/\/+$/, '');
  }

  /** The packages; `fresh` when their files are read next */
  async index(fresh = false): Promise<MapPackageIndex> {
    if (!fresh && this.known && Date.now() - this.known.at < INDEX_AGE_MS)
      return this.known.index;
    try {
      const response = await this.fetch(INDEX);
      if (!response.ok)
        throw new MapPackageError(`${INDEX}: HTTP ${response.status}`);
      const parsed = indexSchema.safeParse(await response.json());
      if (!parsed.success)
        throw new MapPackageError(`${INDEX}: ${parsed.error.message}`);
      this.known = { index: parsed.data, at: Date.now() };
      return parsed.data;
    } catch (error) {
      // Which regions there are hardly changes
      if (!fresh && this.known) {
        this.logger.warn(`Map packages: ${String(error)}`);
        return this.known.index;
      }
      throw error instanceof MapPackageError
        ? error
        : new MapPackageError(`${INDEX}: ${String(error)}`);
    }
  }

  /** The package for an area: the largest that holds it, or most of it */
  static choose(
    { packages }: MapPackageIndex,
    bbox: MapBounds,
  ): MapPackage | null {
    const size = ([west, south, east, north]: MapBounds) =>
      Math.max(0, east - west) * Math.max(0, north - south);
    const shared = (other: MapBounds) =>
      size([
        Math.max(bbox[0], other[0]),
        Math.max(bbox[1], other[1]),
        Math.min(bbox[2], other[2]),
        Math.min(bbox[3], other[3]),
      ]);
    return (
      packages
        .filter((entry) => mapBoundsOverlap(entry.bbox, bbox))
        .sort(
          (a, b) =>
            shared(b.bbox) - shared(a.bbox) || size(b.bbox) - size(a.bbox),
        )[0] ?? null
    );
  }

  /** The packages that are not a part of another */
  static regions({ packages }: MapPackageIndex): MapPackage[] {
    return packages.filter(
      (entry) =>
        !packages.some(
          (other) =>
            other !== entry &&
            mapBoundsContain(other.bbox, entry.bbox) &&
            !mapBoundsContain(entry.bbox, other.bbox),
        ),
    );
  }

  open(entry: MapPackage, part: MapAreaPart): Promise<RemotePmtiles> {
    const { file, bytes } = entry[part];
    return RemotePmtiles.open(file, bytes, (range) =>
      this.fetch(file, { Range: range }),
    );
  }

  private fetch(file: string, headers?: Record<string, string>) {
    return fetch(`${this.url}/${file}`, {
      headers: { 'User-Agent': 'OpenAthlete', ...headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }
}

/** A PMTiles file on a web server */
export class RemotePmtiles {
  header!: PmtilesHeader;
  private root!: PmtilesEntry[];
  private readonly directories = new Map<number, Promise<PmtilesEntry[]>>();
  private tag: string | null | undefined;

  private constructor(
    private readonly name: string,
    private readonly bytes: number,
    private readonly ask: (range: string) => Promise<Response>,
  ) {}

  static async open(
    name: string,
    bytes: number,
    ask: (range: string) => Promise<Response>,
  ): Promise<RemotePmtiles> {
    const file = new RemotePmtiles(name, bytes, ask);
    // The format keeps the root directory within the first 16 KB
    const head = await file.read(0, Math.min(16_384, bytes));
    file.header = file.checked(() =>
      readPmtilesHeader(head.subarray(0, PMTILES_HEADER_BYTES)),
    );
    const { root, internalCompression } = file.header;
    file.root = file.checked(() =>
      readPmtilesDirectory(
        head.subarray(root.offset, root.offset + root.length),
        internalCompression,
      ),
    );
    return file;
  }

  /** Where the tiles lie, leaving out those the package does not have */
  async find(keys: MapTileKey[]): Promise<PmtilesEntry[]> {
    const found: PmtilesEntry[] = [];
    for (const key of keys) {
      const id = pmtilesId(key);
      let entry = findPmtilesEntry(this.root, id);
      // The format allows three directories on the way to a tile
      for (let depth = 0; entry?.run === 0 && depth < 3; depth++)
        entry = findPmtilesEntry(await this.leaf(entry), id);
      if (entry?.run) found.push({ ...entry, id, run: 1 });
    }
    return found;
  }

  private leaf({ offset, length }: PmtilesEntry): Promise<PmtilesEntry[]> {
    let leaf = this.directories.get(offset);
    if (!leaf) {
      leaf = this.read(this.header.leaves.offset + offset, length).then(
        (bytes) =>
          this.checked(() =>
            readPmtilesDirectory(bytes, this.header.internalCompression),
          ),
      );
      this.directories.set(offset, leaf);
    }
    return leaf;
  }

  /** Bytes of the tiles, counted from the first one */
  tiles(offset: number, length: number): Promise<Buffer> {
    return this.read(this.header.data.offset + offset, length);
  }

  private checked<T>(read: () => T): T {
    try {
      return read();
    } catch (error) {
      if (error instanceof PmtilesError || error instanceof Error)
        throw new MapPackageError(`${this.name}: ${error.message}`);
      throw error;
    }
  }

  private async read(offset: number, length: number): Promise<Buffer> {
    let response: Response;
    let body: Buffer;
    try {
      response = await this.ask(`bytes=${offset}-${offset + length - 1}`);
      // A server without ranges would send the whole package
      if (response.status !== 206) {
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status} for a range`);
      }
      body = Buffer.from(await response.arrayBuffer());
    } catch (error) {
      throw new MapPackageError(`${this.name}: ${String(error)}`);
    }
    // A package replaced while it is read would give a mixture of both
    const total = Number(response.headers.get('content-range')?.split('/')[1]);
    const tag = response.headers.get('etag');
    if (this.tag === undefined) this.tag = tag;
    if (body.length !== length || total !== this.bytes || tag !== this.tag)
      throw new MapPackageError(`${this.name}: changed while it was read`);
    return body;
  }
}
