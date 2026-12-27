import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';

import { Prisma, Route, RouteMap } from '@openathlete/database';
import {
  BuildRouteMapDto,
  MAX_COURSE_METRES,
  MAX_ROUTES,
  MAX_ROUTE_MAP_TILES,
  RouteDto,
  RouteMapDto,
  RoutePlanDto,
  RouteSummaryDto,
  RouteWaypointDto,
  SavePlannedRouteDto,
  UpdateRouteDto,
  WatchRouteDto,
  courseAlong,
  courseStretches,
  metresAlong,
  routeMapDetailSchema,
  routeMapTiles,
  routePlanSchema,
  routeWaypointSchema,
  speedOnSlope,
  withAltitudes,
} from '@openathlete/shared';

import { AuthUser } from 'src/modules/auth/decorators/user.decorator';
import { PrismaService } from 'src/modules/prisma/services/prisma.service';
import { QueueService } from 'src/modules/queue/queue.service';

import { StoredCourseProfile, courseFromGpx } from '../helpers/race-course';
import {
  CourseFile,
  MAX_COURSE_BYTES,
  RaceCourseService,
} from './race-course.service';
import { MAP_SOURCES } from './route-map/map-sources';
import { RouteMapService } from './route-map/route-map.service';

/**
 * The flat speed behind a route's expected times until the athlete has run
 * enough for their own: only the shape matters, the watch scales the times
 * to the day.
 */
const DEFAULT_SPEED = 2.6;

type RouteWithMap = Route & { map: RouteMap | null };

/** The routes an athlete follows on their watch, and their offline maps */
@Injectable()
export class RouteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courses: RaceCourseService,
    private readonly maps: RouteMapService,
    private readonly queue: QueueService,
  ) {}

  private athleteId(user: AuthUser): number {
    const athleteId = user.athlete?.athleteId;
    if (!athleteId) throw new ForbiddenException('Only an athlete has routes');
    return athleteId;
  }

  private async route(user: AuthUser, routeId: number): Promise<RouteWithMap> {
    const route = await this.prisma.route.findFirst({
      where: { routeId, athleteId: this.athleteId(user) },
      include: { map: true },
    });
    if (!route) throw new NotFoundException('Route not found');
    return route;
  }

  async list(user: AuthUser): Promise<RouteSummaryDto[]> {
    const routes = await this.prisma.route.findMany({
      where: { athleteId: this.athleteId(user) },
      include: { map: true },
      // The samples of 200 routes would be megabytes
      omit: { profile: true, plan: true },
      orderBy: { createdAt: 'desc' },
    });
    return routes.map(toSummary);
  }

  async get(user: AuthUser, routeId: number): Promise<RouteDto> {
    return toDto(await this.route(user, routeId));
  }

  /** A route as the watch follows it: with the sums that remain ahead */
  async forWatch(user: AuthUser, routeId: number): Promise<WatchRouteDto> {
    const route = await this.route(user, routeId);
    const own = await this.courses.ownSpeeds(route.athleteId, new Date());
    const dto = toDto(route);
    return {
      ...dto,
      track: runningSums(dto.profile, speedOnSlope(own, DEFAULT_SPEED)),
    };
  }

  async create(
    user: AuthUser,
    file: CourseFile | undefined,
    fallbackName?: string,
  ): Promise<RouteDto> {
    const athleteId = this.athleteId(user);
    if (!file?.buffer?.length) throw new BadRequestException('GPX_INVALID');
    if (file.size > MAX_COURSE_BYTES)
      throw new PayloadTooLargeException('GPX_LIMIT');
    await this.checkRoom(athleteId);
    const parsed = courseFromGpx(file.buffer);
    const route = await this.prisma.route.create({
      data: {
        athleteId,
        name: (parsed.name || fallbackName?.trim() || 'Route').slice(0, 100),
        distance: parsed.distance,
        climb: parsed.climb,
        descent: parsed.descent,
        profile: parsed.profile as unknown as Prisma.InputJsonValue,
        waypoints: parsed.waypoints.map(({ name, distance }) => ({
          name,
          distance,
          lap: true,
        })),
      },
      include: { map: true },
    });
    return toDto(route);
  }

  private async checkRoom(athleteId: number): Promise<void> {
    if ((await this.prisma.route.count({ where: { athleteId } })) >= MAX_ROUTES)
      throw new ConflictException('ROUTE_LIMIT');
  }

  async createPlanned(
    user: AuthUser,
    body: SavePlannedRouteDto,
  ): Promise<RouteDto> {
    const athleteId = this.athleteId(user);
    await this.checkRoom(athleteId);
    return toDto(
      await this.prisma.route.create({
        data: { athleteId, ...plannedRoute(body) },
        include: { map: true },
      }),
    );
  }

  /** Another line for a route; its offline map follows it */
  async updatePlanned(
    user: AuthUser,
    routeId: number,
    body: SavePlannedRouteDto,
  ): Promise<RouteDto> {
    const before = await this.route(user, routeId);
    const data = plannedRoute(body);
    const { latlng } = before.profile as unknown as StoredCourseProfile;
    const moved = !sameLine(
      latlng,
      (data.profile as unknown as StoredCourseProfile).latlng,
    );
    const route = await this.prisma.route.update({
      where: { routeId },
      data,
      include: { map: true },
    });
    if (!route.map || !moved) return toDto(route);
    const { width, detail } = toMap(route.map);
    try {
      await this.buildMap(user, routeId, { width, detail });
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      // Too large along the new line: none is better than one beside it
      await this.removeMap(user, routeId);
    }
    return this.get(user, routeId);
  }

  async update(
    user: AuthUser,
    routeId: number,
    { name, waypoints }: UpdateRouteDto,
  ): Promise<RouteDto> {
    const route = await this.route(user, routeId);
    if (waypoints?.some(({ distance }) => distance > route.distance))
      throw new BadRequestException('WAYPOINT_OFF_COURSE');
    return toDto(
      await this.prisma.route.update({
        where: { routeId },
        data: {
          ...(name && { name }),
          ...(waypoints && {
            waypoints: [...waypoints].sort((a, b) => a.distance - b.distance),
          }),
        },
        include: { map: true },
      }),
    );
  }

  async remove(user: AuthUser, routeId: number): Promise<void> {
    await this.route(user, routeId);
    await this.prisma.route.delete({ where: { routeId } });
    await this.maps.dropUnusedTiles();
  }

  /** Has the offline map of a route built, in place of the one before */
  async buildMap(
    user: AuthUser,
    routeId: number,
    { width, detail }: BuildRouteMapDto,
  ): Promise<RouteMapDto> {
    const route = await this.route(user, routeId);
    const { latlng } = route.profile as unknown as StoredCourseProfile;
    const tiles = routeMapTiles(latlng, width, detail, MAX_ROUTE_MAP_TILES);
    if (tiles.length > MAX_ROUTE_MAP_TILES)
      throw new BadRequestException('MAP_TOO_LARGE');
    const version = Date.now().toString(36);
    const data = {
      width,
      detail,
      version,
      status: 'BUILDING' as const,
      failure: null,
      done: 0,
      total: tiles.length,
      tiles: tiles.map(BigInt),
      bytes: 0,
    };
    const map = await this.prisma.routeMap.upsert({
      where: { routeId },
      create: { ...data, routeId },
      update: data,
    });
    await this.queue.addRouteMapJob({ routeId, version });
    return toMap(map);
  }

  async removeMap(user: AuthUser, routeId: number): Promise<void> {
    await this.route(user, routeId);
    await this.prisma.routeMap.deleteMany({ where: { routeId } });
    await this.maps.dropUnusedTiles();
  }

  /** A part of the map, as RouteMapService.chunk writes it */
  async mapChunk(
    user: AuthUser,
    routeId: number,
    version: string,
    from: number,
  ): Promise<Buffer> {
    const { map } = await this.route(user, routeId);
    if (map?.status !== 'READY') throw new NotFoundException('Map not ready');
    // Built anew meanwhile: the numbers of its tiles are others
    if (map.version !== version) throw new ConflictException('MAP_CHANGED');
    return this.maps.chunk(map.tiles, from);
  }
}

function toMap(map: RouteMap): RouteMapDto {
  return {
    width: map.width,
    detail: routeMapDetailSchema.catch('normal').parse(map.detail),
    status: map.status,
    failure:
      map.failure === 'OUTSIDE' || map.failure === 'SOURCE'
        ? map.failure
        : null,
    done: map.done,
    total: map.total,
    tiles: map.status === 'READY' ? map.tiles.length : 0,
    bytes: map.bytes,
    version: map.version,
    attribution: MAP_SOURCES.map(({ attribution }) => attribution).join(' · '),
  };
}

function toSummary(
  route: Omit<RouteWithMap, 'profile' | 'plan'>,
): RouteSummaryDto {
  return {
    routeId: route.routeId,
    name: route.name,
    distance: route.distance,
    climb: route.climb,
    descent: route.descent,
    waypoints: routeWaypointSchema.array().parse(route.waypoints),
    updatedAt: route.updatedAt.toISOString(),
    map: route.map && toMap(route.map),
  };
}

function toDto(route: RouteWithMap): RouteDto {
  const { distance, altitude, latlng } =
    route.profile as unknown as StoredCourseProfile;
  return {
    ...toSummary(route),
    plan: route.plan ? routePlanSchema.parse(route.plan) : null,
    profile: { distance, altitude, latlng },
  };
}

/** The same to about a centimetre: the database rounds the last digits */
function sameLine(a: [number, number][], b: [number, number][]): boolean {
  return (
    a.length === b.length &&
    a.every(
      ([latitude, longitude], i) =>
        Math.abs(latitude - b[i][0]) < 1e-7 &&
        Math.abs(longitude - b[i][1]) < 1e-7,
    )
  );
}

/** What is stored of a route drawn in the planner */
function plannedRoute({ name, profile, points, line }: SavePlannedRouteDto) {
  const along = withAltitudes(line);
  // Drawn by hand only, away from every path
  if (!along) throw new BadRequestException('ROUTE_NO_ALTITUDE');
  const course = courseAlong(along);
  if (!course) throw new BadRequestException('ROUTE_TOO_SHORT');
  if (course.distance > MAX_COURSE_METRES)
    throw new BadRequestException('ROUTE_TOO_LONG');
  const metres = metresAlong(line);
  const distanceOf = (index: number) =>
    Math.min(course.distance, Math.round(metres[index] * 10) / 10);
  const plan: RoutePlanDto = {
    profile,
    points: points.map(({ latlng, straight, index }) => ({
      latlng,
      straight,
      distance: distanceOf(index),
    })),
  };
  const waypoints: RouteWaypointDto[] = points.flatMap(({ waypoint, index }) =>
    waypoint ? [{ ...waypoint, distance: distanceOf(index) }] : [],
  );
  return {
    name,
    distance: course.distance,
    climb: course.climb,
    descent: course.descent,
    profile: course.profile as unknown as Prisma.InputJsonValue,
    waypoints,
    plan,
  };
}

/**
 * What has been climbed, descended and spent up to each sample. On the
 * stretches the plan of a race is reckoned on, so the climb ahead at the
 * start is the climb the route is listed with.
 */
export function runningSums(
  profile: { distance: number[]; altitude: number[] },
  speed: (slope: number) => number,
): WatchRouteDto['track'] {
  const track: WatchRouteDto['track'] = {
    ascent: [],
    descent: [],
    seconds: [],
  };
  const stretches = courseStretches(profile);
  let index = 0;
  let ascent = 0;
  let descent = 0;
  let seconds = 0;
  const round = (value: number) => Math.round(value * 10) / 10;
  for (const metres of profile.distance) {
    // The stretches wholly behind this sample
    while (index < stretches.length && stretches[index].to <= metres) {
      const { from, to, grade } = stretches[index++];
      ascent += Math.max(0, grade * (to - from));
      descent += Math.max(0, -grade * (to - from));
      seconds += (to - from) / speed(grade);
    }
    const within = stretches[index];
    const part = within ? Math.max(0, metres - within.from) : 0;
    const grade = within?.grade ?? 0;
    track.ascent.push(round(ascent + Math.max(0, grade * part)));
    track.descent.push(round(descent + Math.max(0, -grade * part)));
    track.seconds.push(round(seconds + (part ? part / speed(grade) : 0)));
  }
  return track;
}
