import { Injectable, Logger } from '@nestjs/common';

import { MapArea, Prisma } from '@openathlete/database';
import {
  MAP_AREA_ZOOMS,
  MapAreaPart,
  MapAreaShape,
  MapBounds,
  mapAreaTiles,
} from '@openathlete/shared';

import { PrismaService } from 'src/modules/prisma/services/prisma.service';

import { PmtilesCut, planPmtilesCut } from '../../helpers/pmtiles';
import { MapPackageService, RemotePmtiles } from './map-package.service';

/** One row of a file: small enough to stream through a NAS's memory */
export const MAP_PIECE_BYTES = 1024 * 1024;
/** Tiles this close together are read at once with what lies between */
const MAX_GAP = 64 * 1024;
const MAX_READ = 4 * 1024 * 1024;
const READS_AT_ONCE = 3;

/** A later cut, or the area was removed */
class Superseded extends Error {}

/** Cuts the areas out of the map packages */
@Injectable()
export class MapAreaBuildService {
  private readonly logger = new Logger(MapAreaBuildService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly packages: MapPackageService,
  ) {}

  async build(mapAreaId: number, version: string): Promise<void> {
    const area = await this.prisma.mapArea.findFirst({
      where: { mapAreaId, version, status: 'BUILDING' },
    });
    if (!area) return;
    try {
      await this.cut(area);
    } catch (error) {
      if (!(error instanceof Superseded)) throw error;
      await this.prisma.mapAreaPiece.deleteMany({
        where: { mapAreaId, version },
      });
    }
  }

  /** After the last attempt: the app offers to try again */
  async markFailed(mapAreaId: number, version: string): Promise<void> {
    await this.prisma.mapArea.updateMany({
      where: { mapAreaId, version, status: 'BUILDING' },
      data: { status: 'FAILED', failure: 'SOURCE' },
    });
    await this.prisma.mapAreaPiece.deleteMany({
      where: { mapAreaId, version },
    });
  }

  private async cut(area: MapArea): Promise<void> {
    const { mapAreaId, version } = area;
    const bbox = area.bbox as MapBounds;
    const shape: MapAreaShape = area.width
      ? { line: area.line as [number, number][], width: area.width }
      : { bbox };
    const index = await this.packages.index(true);
    const source = MapPackageService.choose(index, bbox);

    const files: { part: MapAreaPart; file: RemotePmtiles; cut: PmtilesCut }[] =
      [];
    for (const part of ['map', 'height'] as const) {
      if (!source) break;
      const file = await this.packages.open(source, part);
      const zooms = MAP_AREA_ZOOMS[part];
      const tiles = await file.find(
        zooms.flatMap((zoom) => mapAreaTiles(shape, zoom)),
      );
      if (!tiles.length) break;
      files.push({
        part,
        file,
        cut: planPmtilesCut(file.header, tiles, {
          bbox,
          zooms,
          metadata: {
            name: source.id,
            attribution: index.attribution
              .map(({ producer, license }) => `${producer} (${license})`)
              .join(', '),
          },
        }),
      });
    }
    if (files.length < 2) {
      await this.prisma.mapArea.updateMany({
        where: { mapAreaId, version },
        data: { status: 'FAILED', failure: 'OUTSIDE' },
      });
      return;
    }

    // An earlier attempt may have left some
    await this.prisma.mapAreaPiece.deleteMany({
      where: { mapAreaId, version },
    });
    const total = files.reduce((sum, { cut }) => sum + cut.bytes, 0);
    let done = 0;
    for (const { part, file, cut } of files) {
      const pieces = new PieceWriter((number, data) =>
        this.savePiece({ mapAreaId, version, part, number, data }),
      );
      await pieces.write(cut.head);
      for (const chunk of batches(readsFor(cut.spans), READS_AT_ONCE)) {
        const read = await Promise.all(
          chunk.map(({ offset, length }) => file.tiles(offset, length)),
        );
        for (const [i, { offset, spans }] of chunk.entries())
          for (const span of spans)
            await pieces.write(
              read[i].subarray(
                span.offset - offset,
                span.offset - offset + span.length,
              ),
            );
        const { count } = await this.prisma.mapArea.updateMany({
          where: { mapAreaId, version },
          data: {
            progress: Math.min(
              99,
              Math.floor((100 * (done + pieces.bytes)) / total),
            ),
          },
        });
        if (count === 0) throw new Superseded();
      }
      await pieces.end();
      if (pieces.bytes !== cut.bytes)
        throw new Error(`Area ${mapAreaId}: ${part} came out at another size`);
      done += cut.bytes;
    }

    const { count } = await this.prisma.mapArea.updateMany({
      where: { mapAreaId, version },
      data: {
        status: 'READY',
        failure: null,
        progress: 100,
        mapBytes: files[0].cut.bytes,
        heightBytes: files[1].cut.bytes,
        dataFrom: new Date(index.osm),
        sources: index.attribution as Prisma.InputJsonValue,
      },
    });
    if (count === 0) throw new Superseded();
    // The watch keeps the old map until it has the new one, not the server
    await this.prisma.mapAreaPiece.deleteMany({
      where: { mapAreaId, version: { not: version } },
    });
    this.logger.log(`Map area ${mapAreaId}: ${total} bytes`);
  }

  private async savePiece(
    data: Prisma.MapAreaPieceUncheckedCreateInput,
  ): Promise<void> {
    try {
      await this.prisma.mapAreaPiece.create({ data });
    } catch (error) {
      // The area was removed meanwhile
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      )
        throw new Superseded();
      throw error;
    }
  }
}

/** Collects bytes into pieces of one size, the last one shorter */
class PieceWriter {
  bytes = 0;
  private number = 0;
  private held: Buffer[] = [];
  private heldBytes = 0;

  constructor(
    private readonly save: (
      number: number,
      data: Uint8Array<ArrayBuffer>,
    ) => Promise<void>,
  ) {}

  async write(data: Buffer): Promise<void> {
    this.bytes += data.length;
    let rest = data;
    while (this.heldBytes + rest.length >= MAP_PIECE_BYTES) {
      const taken = MAP_PIECE_BYTES - this.heldBytes;
      this.held.push(rest.subarray(0, taken));
      rest = rest.subarray(taken);
      await this.flush();
    }
    if (rest.length) {
      this.held.push(rest);
      this.heldBytes += rest.length;
    }
  }

  async end(): Promise<void> {
    if (this.heldBytes) await this.flush();
  }

  private async flush(): Promise<void> {
    await this.save(this.number++, new Uint8Array(Buffer.concat(this.held)));
    this.held = [];
    this.heldBytes = 0;
  }
}

type Span = PmtilesCut['spans'][number];

/** Joins neighbours into single reads, keeping their order */
export function readsFor(spans: Span[]): (Span & { spans: Span[] })[] {
  const reads: (Span & { spans: Span[] })[] = [];
  for (const span of spans) {
    const last = reads.at(-1);
    const end = span.offset + span.length;
    if (
      last &&
      span.offset >= last.offset + last.length &&
      span.offset - (last.offset + last.length) <= MAX_GAP &&
      end - last.offset <= MAX_READ
    ) {
      last.length = end - last.offset;
      last.spans.push(span);
    } else reads.push({ ...span, spans: [span] });
  }
  return reads;
}

function* batches<T>(items: T[], size: number): Generator<T[]> {
  for (let i = 0; i < items.length; i += size) yield items.slice(i, i + size);
}
