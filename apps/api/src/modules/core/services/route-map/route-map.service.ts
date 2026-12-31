import { setTimeout as sleep } from 'node:timers/promises';

import { Injectable, Logger } from '@nestjs/common';

import { MapTileKey, unpackTileKey } from '@openathlete/shared';

import { PrismaService } from 'src/modules/prisma/services/prisma.service';

import { isBlankTile } from '../../helpers/blank-tile';
import { MAP_SOURCES, MapSource, sourceReaches } from './map-sources';

/** A pause after each tile asked for: these are public servers */
const PAUSE_MS = 40;
const TIMEOUT_MS = 20_000;
/** The maps change about once a year */
const REFRESH_DAYS = 180;
/** How often the progress is saved, in tiles */
const PROGRESS_STEP = 20;
/** One answer to the watch: small enough to be repeated on a weak link */
const CHUNK_BYTES = 2_000_000;
/** Tiles read at once for it */
const CHUNK_TILES = 60;
const DAY_MS = 86_400_000;

/** The map servers did not answer: tried again later */
export class MapSourceError extends Error {}

/**
 * Builds the offline maps of routes from the official maps' tiles, and hands
 * them to the watch. A tile is fetched once and shared by all the maps that
 * need it.
 */
@Injectable()
export class RouteMapService {
  private readonly logger = new Logger(RouteMapService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Fetches what a map still lacks. Every tile is saved as it comes, so a
   * retry goes on where the last run stopped. Ends early when the map was
   * removed or asked for anew.
   */
  async build(routeId: number, version: string): Promise<void> {
    const map = await this.prisma.routeMap.findFirst({
      where: { routeId, version, status: 'BUILDING' },
    });
    if (!map) return;

    // Nothing lies under a tile that is blank: at each level a country
    // needs asking only where the level above had a map
    const blank = new Set<string>();
    const kept: bigint[] = [];
    let bytes = 0;
    for (let index = 0; index < map.tiles.length; index++) {
      const key = map.tiles[index];
      const tile = unpackTileKey(Number(key));
      let size = 0;
      for (const source of MAP_SOURCES) {
        const name = ({ z, x, y }: MapTileKey) => `${source.id}/${z}/${x}/${y}`;
        const parent = { z: tile.z - 1, x: tile.x >> 1, y: tile.y >> 1 };
        const length =
          sourceReaches(source, tile) && !blank.has(name(parent))
            ? await this.ensureTile(source, tile, key)
            : 0;
        if (length === 0) blank.add(name(tile));
        size += length;
      }
      if (size > 0) kept.push(key);
      bytes += size;
      if ((index + 1) % PROGRESS_STEP === 0) {
        const { count } = await this.prisma.routeMap.updateMany({
          where: { routeId, version },
          data: { done: index + 1 },
        });
        if (count === 0) return;
      }
    }
    await this.prisma.routeMap.updateMany({
      where: { routeId, version },
      data: {
        done: map.total,
        bytes,
        tiles: kept,
        ...(kept.length
          ? { status: 'READY', failure: null }
          : { status: 'FAILED', failure: 'OUTSIDE' }),
      },
    });
    this.logger.log(
      `Map of route ${routeId}: ${kept.length} of ${map.total} tiles, ${bytes} bytes`,
    );
    await this.dropUnusedTiles();
  }

  /** After the last attempt: the app offers to try again */
  async markFailed(routeId: number, version: string): Promise<void> {
    await this.prisma.routeMap.updateMany({
      where: { routeId, version, status: 'BUILDING' },
      data: { status: 'FAILED', failure: 'SOURCE' },
    });
  }

  /** The tile's bytes, fetched unless a fresh one is stored; 0 when blank */
  private async ensureTile(
    source: MapSource,
    tile: MapTileKey,
    key: bigint,
  ): Promise<number> {
    const [stored] = await this.prisma.$queryRaw<
      { size: number; fetchedAt: Date }[]
    >`
      SELECT coalesce(octet_length(image), 0)::int AS size,
        fetched_at AS "fetchedAt"
      FROM map_tile WHERE source = ${source.id} AND key = ${key}`;
    if (
      stored &&
      stored.fetchedAt.getTime() > Date.now() - REFRESH_DAYS * DAY_MS
    )
      return stored.size;

    let image: Buffer | null;
    try {
      image = await this.fetchTile(source, tile);
    } catch (error) {
      // An old tile is better than no map
      if (stored) return stored.size;
      throw error;
    }
    const data = {
      image: image && new Uint8Array(image),
      fetchedAt: new Date(),
    };
    await this.prisma.mapTile.upsert({
      where: { source_key: { source: source.id, key } },
      create: { source: source.id, key, ...data },
      update: data,
    });
    return image?.length ?? 0;
  }

  /** Null where the source has no map */
  private async fetchTile(
    source: MapSource,
    tile: MapTileKey,
  ): Promise<Buffer | null> {
    const url = source.url(tile);
    let response: Response;
    let body: Buffer;
    try {
      response = await fetch(url, {
        headers: {
          'User-Agent':
            'OpenAthlete (+https://github.com/openathleteorg/openathlete)',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      body = Buffer.from(await response.arrayBuffer());
    } catch (error) {
      throw new MapSourceError(
        `${url}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    await sleep(PAUSE_MS);
    if (response.status === 404 || response.status === 204) return null;
    // An error page must never be stored as a map
    if (
      !response.ok ||
      !response.headers.get('content-type')?.includes('image')
    )
      throw new MapSourceError(`${url}: HTTP ${response.status}`);
    return isBlankTile(body) ? null : body;
  }

  /**
   * A part of a ready map for the watch, from the tile numbered `from` on:
   *
   *   u32  the number to ask for next, 0 at the end
   *   then for each picture: u8 zoom, u32 column, u32 row, u8 layer (the
   *   higher one lies on top), u32 length, the
   *   picture (PNG or JPEG)
   *
   * all big-endian. Pictures, not a file format: the watch has no unzip.
   */
  async chunk(tiles: bigint[], from: number): Promise<Buffer> {
    const parts: Buffer[] = [];
    let bytes = 0;
    let next = from;
    while (next < tiles.length && bytes < CHUNK_BYTES) {
      const keys = tiles.slice(next, next + CHUNK_TILES);
      const rows = await this.prisma.mapTile.findMany({
        where: { key: { in: keys }, image: { not: null } },
      });
      for (const key of keys) {
        const { z, x, y } = unpackTileKey(Number(key));
        for (const source of MAP_SOURCES) {
          const image = rows.find(
            (row) => row.key === key && row.source === source.id,
          )?.image;
          if (!image) continue;
          const head = Buffer.alloc(14);
          head.writeUInt8(z, 0);
          head.writeUInt32BE(x, 1);
          head.writeUInt32BE(y, 5);
          head.writeUInt8(source.layer, 9);
          head.writeUInt32BE(image.length, 10);
          parts.push(head, Buffer.from(image));
          bytes += head.length + image.length;
        }
        next++;
        if (bytes >= CHUNK_BYTES) break;
      }
    }
    const start = Buffer.alloc(4);
    start.writeUInt32BE(next < tiles.length ? next : 0, 0);
    return Buffer.concat([start, ...parts]);
  }

  /**
   * Removes the tiles no map holds any more. One just fetched stays a day:
   * a map removed by mistake is then built again at once.
   */
  async dropUnusedTiles(): Promise<void> {
    await this.prisma.$executeRaw`
      DELETE FROM map_tile
      WHERE fetched_at < ${new Date(Date.now() - DAY_MS)}
        AND key NOT IN (SELECT unnest(tiles) FROM route_map)`;
  }
}
