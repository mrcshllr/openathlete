import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { MapArea, Prisma } from '@openathlete/database';
import {
  CreateMapAreaDto,
  MAX_MAP_AREAS,
  MAX_MAP_AREA_TILES,
  MapAreaDto,
  MapAreaListDto,
  MapAreaPart,
  MapAreaShapeDto,
  MapBounds,
  MapCoverageDto,
  ReportMapAreasDto,
  SaveWatchMapSettingsDto,
  UpdateMapAreaDto,
  WatchMapSettingsDto,
  mapAreaTiles,
  mapBoundsAlong,
  mapPoiCategorySchema,
  mapSourceSchema,
  watchMapKindSchema,
} from '@openathlete/shared';

import { AuthUser } from 'src/modules/auth/decorators/user.decorator';
import { PrismaService } from 'src/modules/prisma/services/prisma.service';
import { QueueService } from 'src/modules/queue/queue.service';

import { StoredCourseProfile } from '../../helpers/race-course';
import { MAP_PIECE_BYTES } from './map-area-build.service';
import { MapPackageError, MapPackageService } from './map-package.service';

/** A file of an area, any part of which can be read */
export interface MapAreaFile {
  bytes: number;
  version: string;
  read: (from: number, to: number) => AsyncGenerator<Buffer>;
}

/** The vector maps an athlete chose for their watch */
@Injectable()
export class MapAreaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly packages: MapPackageService,
    private readonly queue: QueueService,
  ) {}

  private athleteId(user: AuthUser): number {
    const athleteId = user.athlete?.athleteId;
    if (!athleteId) throw new ForbiddenException('Only an athlete has maps');
    return athleteId;
  }

  private async area(user: AuthUser, mapAreaId: number): Promise<MapArea> {
    const area = await this.prisma.mapArea.findFirst({
      where: { mapAreaId, athleteId: this.athleteId(user) },
    });
    if (!area) throw new NotFoundException('Map area not found');
    return area;
  }

  async list(user: AuthUser): Promise<MapAreaListDto> {
    const athleteId = this.athleteId(user);
    const [areas, settings] = await Promise.all([
      this.prisma.mapArea.findMany({
        where: { athleteId },
        omit: { line: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.settings(athleteId),
    ]);
    return { areas: areas.map(toDto), settings };
  }

  async coverage(): Promise<MapCoverageDto> {
    try {
      const index = await this.packages.index();
      return {
        regions: MapPackageService.regions(index).map(({ name, bbox }) => ({
          name,
          bbox,
        })),
      };
    } catch (error) {
      if (error instanceof MapPackageError)
        throw new ServiceUnavailableException('MAP_PACKAGES_UNAVAILABLE');
      throw error;
    }
  }

  async create(
    user: AuthUser,
    { name, pois, shape }: CreateMapAreaDto,
  ): Promise<MapAreaDto> {
    const athleteId = this.athleteId(user);
    if (
      (await this.prisma.mapArea.count({ where: { athleteId } })) >=
      MAX_MAP_AREAS
    )
      throw new ConflictException('MAP_AREA_LIMIT');
    return this.queued(
      await this.prisma.mapArea.create({
        data: {
          athleteId,
          name,
          pois,
          version: newVersion(),
          ...(await this.shape(athleteId, shape)),
        },
      }),
    );
  }

  /** Name and places reach the watch with the list; only a shape is cut */
  async update(
    user: AuthUser,
    mapAreaId: number,
    { name, pois, shape }: UpdateMapAreaDto,
  ): Promise<MapAreaDto> {
    const { athleteId } = await this.area(user, mapAreaId);
    const area = await this.prisma.mapArea.update({
      where: { mapAreaId },
      data: {
        name,
        pois,
        ...(shape && {
          ...(await this.shape(athleteId, shape)),
          ...freshCut(),
        }),
      },
    });
    return shape ? this.queued(area) : toDto(area);
  }

  /** Cuts it anew, from the packages as they are now */
  async rebuild(user: AuthUser, mapAreaId: number): Promise<MapAreaDto> {
    await this.area(user, mapAreaId);
    return this.queued(
      await this.prisma.mapArea.update({
        where: { mapAreaId },
        data: freshCut(),
      }),
    );
  }

  async remove(user: AuthUser, mapAreaId: number): Promise<void> {
    await this.area(user, mapAreaId);
    await this.prisma.mapArea.deleteMany({ where: { mapAreaId } });
  }

  async file(
    user: AuthUser,
    mapAreaId: number,
    part: MapAreaPart,
    version: string,
  ): Promise<MapAreaFile> {
    const area = await this.area(user, mapAreaId);
    if (area.status !== 'READY')
      throw new NotFoundException('The map is not ready');
    if (area.version !== version) throw new ConflictException('MAP_CHANGED');
    const { prisma } = this;
    return {
      bytes: part === 'map' ? area.mapBytes : area.heightBytes,
      version,
      async *read(from, to) {
        for (
          let number = Math.floor(from / MAP_PIECE_BYTES);
          number * MAP_PIECE_BYTES <= to;
          number++
        ) {
          const piece = await prisma.mapAreaPiece.findUnique({
            where: {
              mapAreaId_version_part_number: {
                mapAreaId,
                version,
                part,
                number,
              },
            },
          });
          // Cut anew while the watch was loading: it asks again
          if (!piece) throw new Error(`Map area ${mapAreaId}: piece missing`);
          const start = number * MAP_PIECE_BYTES;
          yield Buffer.from(piece.data).subarray(
            Math.max(0, from - start),
            to - start + 1,
          );
        }
      },
    };
  }

  /** What the watch holds; an area it does not name is not on it */
  async report(user: AuthUser, { areas }: ReportMapAreasDto): Promise<void> {
    const athleteId = this.athleteId(user);
    const watchAt = new Date();
    await this.prisma.$transaction([
      this.prisma.mapArea.updateMany({
        where: {
          athleteId,
          mapAreaId: { notIn: areas.map(({ mapAreaId }) => mapAreaId) },
        },
        data: { watchVersion: null, watchProgress: 0, watchAt: null },
      }),
      ...areas.map(({ mapAreaId, version, progress }) =>
        this.prisma.mapArea.updateMany({
          where: { athleteId, mapAreaId },
          data: { watchVersion: version, watchProgress: progress, watchAt },
        }),
      ),
    ]);
  }

  private async settings(athleteId: number): Promise<WatchMapSettingsDto> {
    const stored = await this.prisma.watchMapSettings.findUnique({
      where: { athleteId },
    });
    const kind = watchMapKindSchema.safeParse(stored?.kind);
    return stored && kind.success
      ? { kind: kind.data, changedAt: stored.changedAt.toISOString() }
      : { kind: 'VECTOR', changedAt: null };
  }

  /** The latest change wins, as for the sports' settings */
  async saveSettings(
    user: AuthUser,
    { kind, changedAt }: SaveWatchMapSettingsDto,
  ): Promise<WatchMapSettingsDto> {
    const athleteId = this.athleteId(user);
    const now = new Date();
    const claimed = changedAt ? new Date(changedAt) : now;
    const changed = claimed > now ? now : claimed;
    const { count } = await this.prisma.watchMapSettings.createMany({
      data: { athleteId, kind, changedAt: changed },
      skipDuplicates: true,
    });
    if (count === 0)
      await this.prisma.watchMapSettings.updateMany({
        where: { athleteId, changedAt: { lt: changed } },
        data: { kind, changedAt: changed },
      });
    return this.settings(athleteId);
  }

  private async shape(athleteId: number, shape: MapAreaShapeDto) {
    if ('bbox' in shape)
      return {
        bbox: shape.bbox,
        width: null,
        line: Prisma.DbNull,
        routeId: null,
      };
    const { routeId, width } = shape;
    const route = await this.prisma.route.findFirst({
      where: { routeId, athleteId },
      select: { profile: true },
    });
    if (!route) throw new NotFoundException('Route not found');
    const line = (route.profile as unknown as StoredCourseProfile).latlng;
    if (mapAreaTiles({ line, width }, 14).length > MAX_MAP_AREA_TILES)
      throw new BadRequestException('MAP_AREA_TOO_LARGE');
    return { bbox: mapBoundsAlong(line, width), width, line, routeId };
  }

  private async queued(area: MapArea): Promise<MapAreaDto> {
    const { mapAreaId, version } = area;
    await this.queue.addMapAreaJob({ mapAreaId, version });
    return toDto(area);
  }
}

const newVersion = () => Date.now().toString(36);
const freshCut = () => ({
  version: newVersion(),
  status: 'BUILDING' as const,
  failure: null,
  progress: 0,
});

function toDto(area: Omit<MapArea, 'line'>): MapAreaDto {
  return {
    mapAreaId: area.mapAreaId,
    name: area.name,
    pois: area.pois.flatMap(
      (poi) => mapPoiCategorySchema.safeParse(poi).data ?? [],
    ),
    bbox: area.bbox as MapBounds,
    routeId: area.routeId,
    width: area.width,
    status: area.status,
    failure:
      area.failure === 'OUTSIDE' || area.failure === 'SOURCE'
        ? area.failure
        : null,
    progress: area.progress,
    version: area.version,
    mapBytes: area.mapBytes,
    heightBytes: area.heightBytes,
    dataFrom: area.dataFrom?.toISOString() ?? null,
    sources: mapSourceSchema.array().safeParse(area.sources).data ?? [],
    watch:
      area.watchVersion && area.watchAt
        ? {
            version: area.watchVersion,
            progress: area.watchProgress,
            at: area.watchAt.toISOString(),
          }
        : null,
  };
}
