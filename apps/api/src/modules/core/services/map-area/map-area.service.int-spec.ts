import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  ApiEnvSchemaType,
  MapAreaDto,
  MapAreaPart,
  MapBounds,
  mapAreaTiles,
} from '@openathlete/shared';

import { AuthUser } from 'src/modules/auth/decorators/user.decorator';
import {
  DELETED_ATHLETE_ID,
  DELETED_USER_ID,
  accountFixtureSql,
} from 'src/modules/auth/services/account-deletion.fixture';
import { PrismaService } from 'src/modules/prisma/services/prisma.service';
import { QueueService } from 'src/modules/queue/queue.service';

import {
  PmtilesEntry,
  PmtilesHeader,
  findPmtilesEntry,
  planPmtilesCut,
  pmtilesId,
  readPmtilesDirectory,
  readPmtilesHeader,
} from '../../helpers/pmtiles';
import { MAP_PIECE_BYTES, MapAreaBuildService } from './map-area-build.service';
import { MapAreaService } from './map-area.service';
import { MapPackageService } from './map-package.service';

const databaseUrl = process.env.INTEGRATION_DATABASE_URL;
if (!databaseUrl)
  throw new Error(
    'INTEGRATION_DATABASE_URL must point to a disposable test database',
  );

const REGION: MapBounds = [10.9, 47.3, 11.4, 47.7];
const AREA: MapBounds = [11, 47.4, 11.2, 47.5];

/** What the test's package holds for a tile: it names itself */
const content = (id: number, size: number) => {
  const tile = Buffer.alloc(size, id % 251);
  tile.write(String(id));
  return tile;
};

/** A whole package, written by the same planner the cuts come from */
function packageOf(zooms: number[], size: number): Buffer {
  const ids = zooms
    .flatMap((zoom) => mapAreaTiles({ bbox: REGION }, zoom))
    .map(pmtilesId)
    .sort((a, b) => a - b);
  const entries = ids.map((id, i): PmtilesEntry => ({
    id,
    run: 1,
    length: size,
    offset: i * size,
  }));
  const { head } = planPmtilesCut(
    { tileCompression: 1, tileType: 1 } as PmtilesHeader,
    entries,
    { bbox: REGION, zooms, metadata: {} },
  );
  return Buffer.concat([head, ...ids.map((id) => content(id, size))]);
}

const files: Record<string, Buffer> = {
  'a-map.pmtiles': packageOf([11, 12, 13, 14], 9_000),
  'a-height.pmtiles': packageOf([11, 12], 400_000),
};
const index = {
  format: 1,
  osm: '2026-12-29T21:17:27Z',
  packages: [
    {
      id: 'a',
      name: 'Region',
      bbox: REGION,
      map: { file: 'a-map.pmtiles', bytes: files['a-map.pmtiles'].length },
      height: {
        file: 'a-height.pmtiles',
        bytes: files['a-height.pmtiles'].length,
      },
    },
  ],
  attribution: [
    {
      name: 'OpenStreetMap',
      producer: 'OpenStreetMap contributors',
      license: 'ODbL',
      website: 'https://www.openstreetmap.org/copyright',
    },
  ],
};

describe('map areas (PostgreSQL)', () => {
  let prisma: PrismaService;
  let service: MapAreaService;
  let cutter: MapAreaBuildService;
  let tag: (asked: number) => string;
  let asked: number;
  const jobs: { mapAreaId: number; version: string }[] = [];
  const realFetch = global.fetch;
  const athlete = {
    userId: DELETED_USER_ID,
    athlete: { athleteId: DELETED_ATHLETE_ID },
  } as unknown as AuthUser;
  const other = {
    userId: 999_002,
    athlete: { athleteId: 999_002 },
  } as unknown as AuthUser;

  const find = async (mapAreaId: number): Promise<MapAreaDto> =>
    (await service.list(athlete)).areas.find(
      (area) => area.mapAreaId === mapAreaId,
    )!;
  const create = (bbox = AREA) =>
    service.create(athlete, { name: 'Home', pois: ['WATER'], shape: { bbox } });
  const load = async (
    { mapAreaId, version }: MapAreaDto,
    part: MapAreaPart,
    from = 0,
    to?: number,
  ) => {
    const file = await service.file(athlete, mapAreaId, part, version);
    const chunks: Buffer[] = [];
    for await (const chunk of file.read(from, to ?? file.bytes - 1))
      chunks.push(chunk);
    return Buffer.concat(chunks);
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    prisma = new PrismaService();
    await prisma.$connect();
    const packages = new MapPackageService({
      get: () => 'https://maps.example/',
    } as unknown as ConfigService<ApiEnvSchemaType, true>);
    cutter = new MapAreaBuildService(prisma, packages);
    service = new MapAreaService(prisma, packages, {
      addMapAreaJob: async (job: (typeof jobs)[number]) => {
        jobs.push(job);
      },
    } as unknown as QueueService);
  });

  beforeEach(async () => {
    const tables = await prisma.$queryRaw<{ name: string }[]>`
      SELECT tablename AS name FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    await prisma.$executeRawUnsafe(
      `TRUNCATE ${tables.map(({ name }) => `"${name}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
    for (const sql of accountFixtureSql) await prisma.$executeRawUnsafe(sql);
    // The fixture's own area has an id the sequence does not know of
    await prisma.mapArea.deleteMany();
    await prisma.watchMapSettings.deleteMany();
    jobs.length = 0;
    asked = 0;
    tag = () => '"one"';
    global.fetch = (async (url: string, init?: RequestInit) => {
      const name = url.replace('https://maps.example/', '');
      if (name === 'alpen.json') return Response.json(index);
      const range = new Headers(init?.headers).get('range')!;
      const [from, to] = range.replace('bytes=', '').split('-').map(Number);
      const file = files[name];
      return new Response(new Uint8Array(file.subarray(from, to + 1)), {
        status: 206,
        headers: {
          'content-range': `bytes ${from}-${to}/${file.length}`,
          etag: tag(asked++),
        },
      });
    }) as typeof fetch;
  });

  afterAll(async () => {
    global.fetch = realFetch;
    await prisma.$disconnect();
  });

  it('cuts an area with every tile the watch asks for', async () => {
    const created = await create();
    expect(created).toMatchObject({ status: 'BUILDING', watch: null });
    expect(jobs).toEqual([
      { mapAreaId: created.mapAreaId, version: created.version },
    ]);
    await cutter.build(created.mapAreaId, created.version);

    const area = await find(created.mapAreaId);
    expect(area).toMatchObject({
      status: 'READY',
      progress: 100,
      dataFrom: '2026-12-29T21:17:27.000Z',
      sources: index.attribution,
    });
    for (const [part, zooms, size] of [
      ['map', [12, 13, 14], 9_000],
      ['height', [12], 400_000],
    ] as const) {
      const file = await load(area, part);
      expect(file).toHaveLength(
        part === 'map' ? area.mapBytes : area.heightBytes,
      );
      const { root, data } = readPmtilesHeader(file);
      const entries = readPmtilesDirectory(
        file.subarray(root.offset, root.offset + root.length),
        2,
      );
      const keys = zooms.flatMap((zoom) => mapAreaTiles({ bbox: AREA }, zoom));
      expect(entries.reduce((sum, { run }) => sum + run, 0)).toBe(keys.length);
      for (const key of keys) {
        const id = pmtilesId(key);
        const { offset, length } = findPmtilesEntry(entries, id)!;
        const at = data.offset + offset;
        expect(file.subarray(at, at + length).equals(content(id, size))).toBe(
          true,
        );
      }
    }
    // Neighbours are read together, not tile by tile
    expect(asked).toBeLessThan(40);
  });

  it('hands out any part of a file, over the borders of its pieces', async () => {
    const { mapAreaId, version } = await create();
    await cutter.build(mapAreaId, version);
    const area = await find(mapAreaId);
    const whole = await load(area, 'height');
    expect(whole.length).toBeGreaterThan(2 * MAP_PIECE_BYTES);
    const [from, to] = [MAP_PIECE_BYTES - 10, 2 * MAP_PIECE_BYTES + 5];
    const part = await load(area, 'height', from, to);
    expect(part.equals(whole.subarray(from, to + 1))).toBe(true);
    await expect(
      service.file(other, mapAreaId, 'map', version),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.file(athlete, mapAreaId, 'map', 'older'),
    ).rejects.toThrow('MAP_CHANGED');
  });

  it('renames and marks other places without cutting anew', async () => {
    const { mapAreaId, version } = await create();
    await cutter.build(mapAreaId, version);
    const area = await service.update(athlete, mapAreaId, {
      name: 'Zugspitze',
      pois: ['SUMMIT', 'OTHER'],
    });
    expect(area).toMatchObject({
      name: 'Zugspitze',
      pois: ['SUMMIT', 'OTHER'],
      status: 'READY',
      version,
    });
    expect(jobs).toHaveLength(1);
    await expect(
      service.update(other, mapAreaId, { name: 'Mine' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('cuts anew for another shape and drops the old files', async () => {
    const { mapAreaId, version } = await create();
    await cutter.build(mapAreaId, version);
    await new Promise((resolve) => setTimeout(resolve, 2));
    const next = await service.update(athlete, mapAreaId, {
      shape: { bbox: [11, 47.4, 11.1, 47.5] },
    });
    expect(next).toMatchObject({ status: 'BUILDING', progress: 0 });
    expect(next.version).not.toBe(version);
    // The job of the first shape has nothing left to do
    await cutter.build(mapAreaId, version);
    expect((await find(mapAreaId)).status).toBe('BUILDING');
    await cutter.build(mapAreaId, next.version);
    const versions = await prisma.mapAreaPiece.groupBy({ by: ['version'] });
    expect(versions.map((row) => row.version)).toEqual([next.version]);
  });

  it('follows a route, and keeps the strip when the route goes', async () => {
    const [{ routeId }] = await prisma.route.findMany();
    const created = await service.create(athlete, {
      name: 'Loop',
      pois: [],
      shape: { routeId, width: 1000 },
    });
    expect(created).toMatchObject({ routeId, width: 1000 });
    await prisma.route.deleteMany();
    await cutter.build(created.mapAreaId, created.version);
    expect(await find(created.mapAreaId)).toMatchObject({
      status: 'READY',
      routeId: null,
      width: 1000,
    });
    await expect(
      service.create(athlete, {
        name: 'Gone',
        pois: [],
        shape: { routeId, width: 1000 },
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('says when there is no map there', async () => {
    const { mapAreaId, version } = await create([7, 45, 7.2, 45.2]);
    await cutter.build(mapAreaId, version);
    expect(await find(mapAreaId)).toMatchObject({
      status: 'FAILED',
      failure: 'OUTSIDE',
    });
  });

  it('never mixes two versions of a package', async () => {
    const { mapAreaId, version } = await create();
    tag = (request) => (request < 3 ? '"one"' : '"two"');
    await expect(cutter.build(mapAreaId, version)).rejects.toThrow(
      'changed while it was read',
    );
    await cutter.markFailed(mapAreaId, version);
    expect(await find(mapAreaId)).toMatchObject({
      status: 'FAILED',
      failure: 'SOURCE',
    });
    expect(await prisma.mapAreaPiece.count()).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 2));
    tag = () => '"two"';
    const again = await service.rebuild(athlete, mapAreaId);
    await cutter.build(mapAreaId, again.version);
    expect((await find(mapAreaId)).status).toBe('READY');
  });

  it('knows what the watch holds', async () => {
    const [one, two] = [await create(), await create()];
    await service.report(athlete, {
      areas: [
        { mapAreaId: one.mapAreaId, version: one.version, progress: 40 },
        // Removed in the app meanwhile
        { mapAreaId: 999_999, version: 'x', progress: 100 },
      ],
    });
    expect((await find(one.mapAreaId)).watch).toMatchObject({ progress: 40 });
    expect((await find(two.mapAreaId)).watch).toBeNull();
    await service.report(other, {
      areas: [{ mapAreaId: one.mapAreaId, version: 'y', progress: 1 }],
    });
    expect((await find(one.mapAreaId)).watch).toMatchObject({ progress: 40 });
    await service.report(athlete, { areas: [] });
    expect((await find(one.mapAreaId)).watch).toBeNull();
  });

  it('keeps the latest choice of the map kind', async () => {
    expect((await service.list(athlete)).settings).toEqual({
      kind: 'VECTOR',
      changedAt: null,
    });
    await service.saveSettings(athlete, { kind: 'PICTURE' });
    const old = await service.saveSettings(athlete, {
      kind: 'VECTOR',
      changedAt: '2026-01-01T00:00:00Z',
    });
    expect(old.kind).toBe('PICTURE');
  });
});
