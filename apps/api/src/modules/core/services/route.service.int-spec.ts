import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { SavePlannedRouteDto, packTileKey } from '@openathlete/shared';

import { AuthUser } from 'src/modules/auth/decorators/user.decorator';
import {
  DELETED_ATHLETE_ID,
  DELETED_USER_ID,
  accountFixtureSql,
} from 'src/modules/auth/services/account-deletion.fixture';
import { PrismaService } from 'src/modules/prisma/services/prisma.service';
import { QueueService } from 'src/modules/queue/queue.service';

import { RaceCourseService } from './race-course.service';
import { RouteMapService } from './route-map/route-map.service';
import { RouteService } from './route.service';

const databaseUrl = process.env.INTEGRATION_DATABASE_URL;
if (!databaseUrl)
  throw new Error(
    'INTEGRATION_DATABASE_URL must point to a disposable test database',
  );

const BLANK = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAMAAABrrFhUAAAAA1BMVEUAAACnej3aAAAAAXRSTlMAQObYZgAAAAlwSFlzAAAOxAAADsQBlSsOGwAAAFRJREFUeJztwQEBAAAAgJD+r+4ICgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgBDwABTfbKBgAAAABJRU5ErkJggg==',
  'base64',
);
/** Not a real picture: only blank tiles are looked into */
const picture = (text: string) => Buffer.from(`picture of ${text}`);

/** 2 km north, up 100 m and down again, with a hut on top */
const gpx = (latitude: number, longitude: number) =>
  Buffer.from(
    `<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="${latitude + 0.009}" lon="${longitude}"><name>Hut</name></wpt><trk><name>Over the hill</name><trkseg>${Array.from(
      { length: 21 },
      (_, i) =>
        `<trkpt lat="${latitude + i * 0.0009}" lon="${longitude}"><ele>${800 + 10 * Math.min(i, 20 - i)}</ele></trkpt>`,
    ).join('')}</trkseg></trk></gpx>`,
  );

/** 2 km north in three points, the way to the last one drawn straight */
const plan = (longitude = 11.1): SavePlannedRouteDto => ({
  name: 'Up and on',
  profile: 'HIKING',
  points: [
    { latlng: [47.6, longitude], straight: false, index: 0, waypoint: null },
    {
      latlng: [47.609, longitude],
      straight: false,
      index: 10,
      waypoint: { name: 'Hut', lap: false },
    },
    { latlng: [47.618, longitude], straight: true, index: 11, waypoint: null },
  ],
  line: [
    ...Array.from({ length: 11 }, (_, i): [number, number, number] => [
      47.6 + i * 0.0009,
      longitude,
      800 + 10 * i,
    ]),
    [47.618, longitude, null],
  ],
});

describe('routes (PostgreSQL)', () => {
  let prisma: PrismaService;
  let maps: RouteMapService;
  let service: RouteService;
  let asked: string[];
  let answer: (url: string) => { status: number; body: Buffer };
  const jobs: { routeId: number; version: string }[] = [];
  const realFetch = global.fetch;

  const athlete = {
    userId: DELETED_USER_ID,
    athlete: { athleteId: DELETED_ATHLETE_ID },
  } as unknown as AuthUser;
  const other = {
    userId: 999_002,
    athlete: { athleteId: 999_002 },
  } as unknown as AuthUser;

  const create = (latitude = 47.6, longitude = 11.1) => {
    const buffer = gpx(latitude, longitude);
    return service.create(athlete, { buffer, size: buffer.length });
  };
  const build = async (routeId: number) => {
    const map = await service.buildMap(athlete, routeId, {
      width: 500,
      detail: 'normal',
    });
    await maps.build(routeId, map.version);
    return (await service.get(athlete, routeId)).map!;
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    prisma = new PrismaService();
    await prisma.$connect();
    maps = new RouteMapService(prisma);
    service = new RouteService(
      prisma,
      new RaceCourseService(prisma, null as never),
      maps,
      {
        addRouteMapJob: async (job: (typeof jobs)[number]) => {
          jobs.push(job);
        },
      } as unknown as QueueService,
    );
  });

  beforeEach(async () => {
    const tables = await prisma.$queryRaw<{ name: string }[]>`
      SELECT tablename AS name FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    await prisma.$executeRawUnsafe(
      `TRUNCATE ${tables.map(({ name }) => `"${name}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
    for (const sql of accountFixtureSql) await prisma.$executeRawUnsafe(sql);
    // The fixture's own route has an id the sequence does not know of
    await prisma.route.deleteMany();
    asked = [];
    jobs.length = 0;
    // Bavaria answers everywhere, Austria has nothing here
    answer = (url) => ({
      status: 200,
      body: url.includes('bayernwolke') ? picture(url) : BLANK,
    });
    global.fetch = (async (url: string) => {
      asked.push(url);
      const { status, body } = answer(url);
      return new Response(new Uint8Array(body), {
        status,
        headers: { 'content-type': 'image/png' },
      });
    }) as typeof fetch;
  });

  afterAll(async () => {
    global.fetch = realFetch;
    await prisma.$disconnect();
  });

  it('imports a route with its waypoints, for its athlete alone', async () => {
    const route = await create();
    expect(route).toMatchObject({
      name: 'Over the hill',
      waypoints: [{ name: 'Hut', lap: true }],
      map: null,
    });
    expect(route.waypoints[0].distance).toBeCloseTo(1000, -2);
    expect(await service.list(athlete)).toHaveLength(1);
    expect(await service.list(other)).toEqual([]);
    await expect(service.get(other, route.routeId)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.list({ userId: 1, athlete: null } as unknown as AuthUser),
    ).rejects.toThrow(ForbiddenException);
  });

  it('gives the watch the climb and the time up to each sample', async () => {
    const route = await create();
    const { track, profile } = await service.forWatch(athlete, route.routeId);
    expect(track.ascent).toHaveLength(profile.distance.length);
    expect(track.ascent.at(-1)).toBeCloseTo(route.climb, -1);
    expect(track.descent.at(-1)).toBeCloseTo(route.descent, -1);
    const half = Math.floor(track.seconds.length / 2);
    // Up takes longer than down
    expect(track.seconds[half]).toBeGreaterThan(track.seconds.at(-1)! * 0.55);
    expect([...track.seconds].sort((a, b) => a - b)).toEqual(track.seconds);
  });

  it('builds a map and hands it to the watch in parts', async () => {
    const { routeId } = await create();
    const map = await build(routeId);
    expect(jobs).toHaveLength(1);
    expect(map).toMatchObject({ status: 'READY', failure: null });
    expect(map.tiles).toBe(map.total);
    // Austria was asked once a corner of the first level, then never below
    const austrian = asked.filter((url) => url.includes('wien.gv.at'));
    expect(austrian.length).toBeLessThanOrEqual(2);

    const seen: number[] = [];
    let next = 0;
    do {
      const chunk = await service.mapChunk(athlete, routeId, map.version, next);
      next = chunk.readUInt32BE(0);
      for (let at = 4; at < chunk.length;) {
        const [z, x, y] = [
          chunk.readUInt8(at),
          chunk.readUInt32BE(at + 1),
          chunk.readUInt32BE(at + 5),
        ];
        expect(chunk.readUInt8(at + 9)).toBe(1);
        const length = chunk.readUInt32BE(at + 10);
        expect(chunk.toString('utf8', at + 14, at + 14 + length)).toContain(
          `/${z}/${x}/${y}`,
        );
        seen.push(packTileKey({ z, x, y }));
        at += 14 + length;
      }
    } while (next);
    expect(new Set(seen).size).toBe(map.tiles);
  });

  it('fetches a tile once for all maps, and drops it with the last', async () => {
    const first = await create();
    await build(first.routeId);
    const fetched = asked.length;
    const second = await create();
    await build(second.routeId);
    expect(asked).toHaveLength(fetched);

    await prisma.mapTile.updateMany({
      data: { fetchedAt: new Date(Date.now() - 2 * 86_400_000) },
    });
    await service.remove(athlete, first.routeId);
    expect(await prisma.mapTile.count()).toBeGreaterThan(0);
    await service.removeMap(athlete, second.routeId);
    expect(await prisma.mapTile.count()).toBe(0);
  });

  it('goes on where it stopped when a server failed', async () => {
    const { routeId } = await create();
    let left = 10;
    const works = answer;
    answer = (url) =>
      left-- > 0 ? works(url) : { status: 503, body: Buffer.from('busy') };
    const { version } = await service.buildMap(athlete, routeId, {
      width: 500,
      detail: 'normal',
    });
    await expect(maps.build(routeId, version)).rejects.toThrow('HTTP 503');
    const before = asked.length;
    answer = works;
    await maps.build(routeId, version);
    const again = asked.slice(before);
    expect(again.some((url) => asked.slice(0, 10).includes(url))).toBe(false);
    expect((await service.get(athlete, routeId)).map).toMatchObject({
      status: 'READY',
    });
  });

  it('says so where neither country has a map', async () => {
    // Berlin: nobody is even asked
    const { routeId } = await create(52.5, 13.4);
    const map = await build(routeId);
    expect(map).toMatchObject({ status: 'FAILED', failure: 'OUTSIDE' });
    expect(asked).toEqual([]);
  });

  it('refuses an area and an old version', async () => {
    const { routeId } = await create();
    const map = await build(routeId);
    await expect(service.mapChunk(athlete, routeId, 'old', 0)).rejects.toThrow(
      'MAP_CHANGED',
    );
    await expect(
      service.mapChunk(other, routeId, map.version, 0),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.update(athlete, routeId, {
        waypoints: [{ name: 'Far', distance: 99_000, lap: true }],
      }),
    ).rejects.toThrow('WAYPOINT_OFF_COURSE');
  });

  it('keeps a planned route and what it was drawn with', async () => {
    const route = await service.createPlanned(athlete, plan());
    expect(route.distance).toBeCloseTo(2000, -2);
    expect(route.climb).toBeGreaterThan(85);
    expect(route.waypoints).toEqual([
      { name: 'Hut', lap: false, distance: route.plan!.points[1].distance },
    ]);
    expect(route.plan).toMatchObject({
      profile: 'HIKING',
      points: [
        { distance: 0, straight: false },
        { latlng: [47.609, 11.1], straight: false },
        { latlng: [47.618, 11.1], straight: true },
      ],
    });
    expect(route.plan!.points[2].distance).toBeCloseTo(route.distance, -1);
    // An imported one has none
    expect((await create()).plan).toBeNull();
    await expect(
      service.createPlanned(athlete, {
        ...plan(),
        line: plan().line.map(([a, b]) => [a, b, null]),
      }),
    ).rejects.toThrow('ROUTE_NO_ALTITUDE');
  });

  it('draws a route anew, its offline map with it', async () => {
    const { routeId } = await service.createPlanned(athlete, plan());
    const map = await build(routeId);
    // Another name on the same line: the map stays
    const renamed = await service.updatePlanned(athlete, routeId, {
      ...plan(),
      name: 'Renamed',
    });
    expect(renamed).toMatchObject({
      name: 'Renamed',
      map: { status: 'READY', version: map.version },
    });
    const moved = await service.updatePlanned(athlete, routeId, plan(11.2));
    expect(moved.map).toMatchObject({ status: 'BUILDING', width: 500 });
    expect(moved.map!.version).not.toBe(map.version);
    expect(jobs).toHaveLength(2);
    await expect(service.updatePlanned(other, routeId, plan())).rejects.toThrow(
      NotFoundException,
    );
  });
});
