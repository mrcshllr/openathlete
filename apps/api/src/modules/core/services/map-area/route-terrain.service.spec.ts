import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

import { AuthUser } from 'src/modules/auth/decorators/user.decorator';

import { readHeightPicture, steepestAround } from '../../helpers/terrain';
import { RouteService } from '../route.service';
import { MapPackageError, MapPackageService } from './map-package.service';
import { RouteTerrainService } from './route-terrain.service';

/** Two tiles around the Zugspitze, as the watch's tests read them */
const FILE = resolve(
  __dirname,
  '../../../../../../watch/Tests/Fixtures/zugspitze-height.pmtiles',
);
const SIZE = statSync(FILE).size;

const setup = (
  latlng: [number, number][],
  bbox = [10.9, 47.35, 11.1, 47.5],
) => {
  const bytes = readFileSync(FILE);
  const asked = jest.spyOn(global, 'fetch').mockImplementation(((
    url: string,
    { headers }: { headers: Record<string, string> },
  ) => {
    if (url.endsWith('alpen.json')) {
      const file = { file: 'height.pmtiles', bytes: SIZE };
      const entry = { id: 'a', name: 'A', bbox, map: file, height: file };
      return Promise.resolve(
        Response.json({
          format: 1,
          osm: '2026-12-30',
          packages: [entry],
          attribution: [],
        }),
      );
    }
    const [from, to] = headers.Range.slice(6).split('-').map(Number);
    return Promise.resolve(
      new Response(bytes.subarray(from, to + 1), {
        status: 206,
        headers: { 'content-range': `bytes ${from}-${to}/${SIZE}` },
      }),
    );
  }) as unknown as typeof fetch);
  const packages = new MapPackageService({ get: () => undefined } as never);
  const routes = {
    get: () => Promise.resolve({ updatedAt: '1', profile: { latlng } }),
  } as unknown as RouteService;
  return { service: new RouteTerrainService(routes, packages), asked };
};

const user = {} as AuthUser;

afterEach(() => jest.restoreAllMocks());

describe('RouteTerrainService', () => {
  it('tells a wall from a lake', async () => {
    // Above the Höllental, and on the Eibsee
    const { service, asked } = setup([
      [47.4215, 10.9885],
      [47.4565, 10.976],
    ]);
    const { steepness } = await service.forRoute(user, 1);
    expect(steepness[0]).toBeGreaterThan(40);
    expect(steepness[1]).toBeLessThan(2);
    // Kept as long as the line is the same
    const before = asked.mock.calls.length;
    await service.forRoute(user, 1);
    expect(asked.mock.calls.length).toBe(before);
  });

  it('says where it knows nothing', async () => {
    const { service } = setup([
      [47.4215, 10.9885],
      [47.4215, 11.3],
    ]);
    const { steepness } = await service.forRoute(user, 1);
    expect(steepness[0]).not.toBeNull();
    expect(steepness[1]).toBeNull();
  });

  it('refuses a route across too much ground', async () => {
    const far = Array.from({ length: 300 }, (_, i): [number, number] => [
      47,
      5 + i * 0.03,
    ]);
    await expect(setup(far).service.forRoute(user, 1)).rejects.toThrow(
      'TERRAIN_TOO_LONG',
    );
  });

  it('answers 503 when the packages cannot be read', async () => {
    const { service } = setup([[47.4215, 10.9885]]);
    jest
      .spyOn(MapPackageService.prototype, 'open')
      .mockRejectedValue(new MapPackageError('gone'));
    await expect(service.forRoute(user, 1)).rejects.toMatchObject({
      status: 503,
      message: 'TERRAIN_UNAVAILABLE',
    });
  });
});

describe('terrain helpers', () => {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const ends = Buffer.alloc(8);
    ends.writeUInt32BE(data.length, 0);
    ends.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
  };

  it('reads each filter of a PNG', () => {
    const side = 5;
    const pixel = (x: number, y: number) => [
      128 + (x % 2),
      (y * 57 + x * 91) % 256,
      x * 40,
    ];
    const raw = (x: number, y: number, i: number) =>
      x < 0 || y < 0 ? 0 : pixel(x, y)[i];
    const rows = Array.from({ length: side }, (_, y) => {
      const line = [y];
      for (let x = 0; x < side; x++)
        for (let i = 0; i < 3; i++) {
          const [a, b, c] = [
            raw(x - 1, y, i),
            raw(x, y - 1, i),
            raw(x - 1, y - 1, i),
          ];
          const p = a + b - c;
          const [pa, pb, pc] = [a, b, c].map((v) => Math.abs(p - v));
          const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          const guess = [0, a, b, (a + b) >> 1, paeth][y];
          line.push((raw(x, y, i) - guess) & 255);
        }
      return Buffer.from(line);
    });
    const header = Buffer.from([0, 0, 0, side, 0, 0, 0, side, 8, 2, 0, 0, 0]);
    const { heights } = readHeightPicture(
      Buffer.concat([
        Buffer.from('89504e470d0a1a0a', 'hex'),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(Buffer.concat(rows))),
        chunk('IEND', Buffer.alloc(0)),
      ]),
    );
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const [r, g, b] = pixel(x, y);
        expect(heights[y * side + x]).toBe(r * 256 + g + b / 256 - 32768);
      }
  });

  it('measures the steepest place within reach', () => {
    // A plane of 45 degrees to the east of x = 20, level before
    const height = (x: number) => Math.max(0, x - 20) * 10;
    const at = (x: number) => steepestAround(height, { x, y: 5 }, 10, 30);
    expect(at(40)).toBeCloseTo(45);
    expect(at(10)).toBe(0);
    expect(at(18)).toBeGreaterThan(20);
    expect(steepestAround(() => NaN, { x: 1, y: 1 }, 10, 30)).toBeNull();
  });
});
