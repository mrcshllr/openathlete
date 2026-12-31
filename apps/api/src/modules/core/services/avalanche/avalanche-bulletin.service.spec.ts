import { AuthUser } from 'src/modules/auth/decorators/user.decorator';
import { PrismaService } from 'src/modules/prisma/services/prisma.service';

import { AVALANCHE_SERVICES, plain } from '../../helpers/avalanche-bulletin';
import {
  Ring,
  isInRegion,
  regionTouches,
  simplifyRing,
} from '../../helpers/avalanche-region';
import { AvalancheBulletinService } from './avalanche-bulletin.service';

const square = (
  west: number,
  south: number,
  east: number,
  north: number,
): Ring => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south],
];

const border = (id: string, ring: Ring, end: string | null = null) => ({
  properties: { id, start_date: null, end_date: end },
  geometry: { type: 'MultiPolygon', coordinates: [[ring]] },
});

const caaml = (day: string, regionID = 'DE-BY-30', published = '16:00') => {
  const before = new Date(Date.parse(day) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  return {
    bulletinID: `${regionID} ${day}`,
    publicationTime: `${before}T${published}:00Z`,
    validTime: {
      startTime: `${before}T16:00:00Z`,
      endTime: `${day}T16:00:00Z`,
    },
    regions: [{ regionID, name: 'Werdenfelser Alpen' }],
    dangerRatings: [
      { mainValue: 'low', elevation: { upperBound: '1800' } },
      { mainValue: 'moderate', elevation: { lowerBound: '1800' } },
    ],
    avalancheProblems: [
      {
        problemType: 'wind_slab',
        aspects: ['N', 'NE'],
        elevation: { lowerBound: 'treeline' },
        validTimePeriod: 'later',
      },
    ],
    avalancheActivity: {
      highlights: 'Triebschnee',
      comment: 'Steil.<br/>Meiden',
    },
  };
};

const NOW = new Date('2026-12-30T10:00:00Z');
const user = { athlete: { athleteId: 7 } } as AuthUser;
const HERE: [number, number, number, number] = [11, 47.4, 11.2, 47.5];

describe('avalanche bulletins', () => {
  let files: Record<string, unknown>;
  let asked: string[];
  const areas = jest.fn();
  const service = () =>
    new AvalancheBulletinService({
      mapArea: { findMany: areas },
    } as unknown as PrismaService);

  const bavaria = (day: string) => `${day}_DE-BY_de_CAAMLv6.json`;

  beforeEach(() => {
    asked = [];
    areas.mockReset().mockResolvedValue([{ bbox: HERE }]);
    files = {
      'DE-BY_micro-regions.geojson.json': {
        features: [
          border('DE-BY-30', square(10.9, 47.3, 11.5, 47.6)),
          border('DE-BY-41', square(11.5, 47.3, 12, 47.6)),
          border('DE-BY-40', square(10.9, 47.3, 11.5, 47.6), '2021-10-01'),
        ],
      },
    };
    for (const { id } of AVALANCHE_SERVICES)
      files[`${id}_micro-regions.geojson.json`] ??= { features: [] };
    jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const name = String(input).split('/').pop()!;
      asked.push(name);
      const file = files[name];
      if (file instanceof Error) throw file;
      return {
        ok: file !== undefined,
        status: file === undefined ? 404 : 200,
        json: async () => file,
      } as Response;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('gives each region of the maps its five latest bulletins', async () => {
    for (let day = 24; day <= 30; day++)
      files[bavaria(`2026-12-${day}`)] = {
        bulletins: [
          caaml(`2026-12-${day}`),
          caaml(`2026-12-${day}`, 'DE-BY-41'),
        ],
      };
    const list = await service().list(user, { lang: 'de', areas: 'true' }, NOW);

    expect(list.incomplete).toBe(false);
    expect(list.regions).toMatchObject([
      { id: 'DE-BY-30', name: 'Werdenfelser Alpen' },
    ]);
    expect(list.bulletins.map(({ validTo }) => validTo.slice(8, 10))).toEqual([
      '30',
      '29',
      '28',
      '27',
      '26',
    ]);
    expect(list.bulletins[0]).toEqual({
      id: 'DE-BY-30 2026-12-30',
      regionIds: ['DE-BY-30'],
      publishedAt: '2026-12-29T16:00:00.000Z',
      validFrom: '2026-12-29T16:00:00.000Z',
      validTo: '2026-12-30T16:00:00.000Z',
      source: {
        name: 'Lawinenwarndienst Bayern',
        website: 'https://lawinenwarndienst.bayern.de',
        license: null,
      },
      dangerRatings: [
        { level: 1, period: 'all_day', lower: null, upper: '1800' },
        { level: 2, period: 'all_day', lower: '1800', upper: null },
      ],
      problems: [
        {
          kind: 'wind_slab',
          aspects: ['N', 'NE'],
          period: 'later',
          lower: 'treeline',
          upper: null,
        },
      ],
      highlights: 'Triebschnee',
      activity: 'Steil.\nMeiden',
      snowpack: '',
      tendency: '',
    });
  });

  it('takes the corrected bulletin of a day', async () => {
    files[bavaria('2026-12-30')] = {
      bulletins: [
        caaml('2026-12-30'),
        { ...caaml('2026-12-30', 'DE-BY-30', '18:30'), bulletinID: 'newer' },
      ],
    };
    const { bulletins } = await service().list(
      user,
      { lang: 'de', areas: 'true' },
      NOW,
    );
    expect(bulletins.map(({ id }) => id)).toEqual(['newer']);
  });

  it('leaves out a bulletin that is not whole, and says so', async () => {
    const { validTime: _, ...endless } = caaml('2026-12-30');
    files[bavaria('2026-12-30')] = { bulletins: [endless] };
    files[bavaria('2026-12-29')] = {
      bulletins: [{ ...caaml('2026-12-29'), dangerRatings: [] }],
    };
    const list = await service().list(user, { lang: 'de', areas: 'true' }, NOW);
    expect(list).toMatchObject({ bulletins: [], incomplete: true });
  });

  it('keeps what it has while a service does not answer', async () => {
    files[bavaria('2026-12-30')] = { bulletins: [caaml('2026-12-30')] };
    const bulletins = service();
    await bulletins.list(user, { lang: 'de', areas: 'true' }, NOW);
    asked = [];
    await bulletins.list(
      user,
      { lang: 'de', areas: 'true' },
      new Date(+NOW + 60_000),
    );
    expect(asked).toEqual([]);

    files[bavaria('2026-12-30')] = new Error('offline');
    const later = new Date(+NOW + 6 * 60_000);
    const list = await bulletins.list(
      user,
      { lang: 'de', areas: 'true' },
      later,
    );
    expect(asked).toContain(bavaria('2026-12-30'));
    expect(list.incomplete).toBe(true);
    expect(list.bulletins).toHaveLength(1);
  });

  it('takes the collection of lawinen.report when a service is down', async () => {
    files[bavaria('2026-12-30')] = new Error('offline');
    files['2026-12-30-DE-BY.json'] = { bulletins: [caaml('2026-12-30')] };
    const list = await service().list(user, { lang: 'de', areas: 'true' }, NOW);
    expect(list.incomplete).toBe(false);
    expect(list.bulletins.map(({ id }) => id)).toEqual(['DE-BY-30 2026-12-30']);
    // Without need it is not asked
    expect(asked).not.toContain('2026-12-29-DE-BY.json');
  });

  it('reads the neighbours that are only in the collection', async () => {
    files['CH_micro-regions.geojson.json'] = {
      features: [border('CH-7121', square(10.9, 47.3, 11.5, 47.6))],
    };
    const { avalancheActivity: _, ...swiss } = caaml('2026-12-30', 'CH-7121');
    const [problem] = swiss.avalancheProblems;
    files['2026-12-30-CH.json'] = {
      bulletins: [
        {
          ...swiss,
          avalancheProblems: [
            { ...problem, comment: 'Wind slabs.<br/>Caution' },
            { ...problem, comment: 'Wind slabs.<br/>Caution' },
          ],
        },
      ],
    };
    const { bulletins } = await service().list(
      user,
      { lang: 'de', areas: 'true' },
      NOW,
    );
    expect(bulletins).toMatchObject([
      { regionIds: ['CH-7121'], activity: 'Wind slabs.\nCaution' },
    ]);
    expect(bulletins[0].problems).toHaveLength(2);
  });

  it('ends a bulletin that holds until midnight on its own day', async () => {
    files[bavaria('2026-12-30')] = {
      bulletins: [
        {
          ...caaml('2026-12-30'),
          validTime: {
            startTime: '2026-12-29T23:00:00+00:00',
            endTime: '2026-12-30T23:00:00+00:00',
          },
        },
      ],
    };
    const { bulletins } = await service().list(
      user,
      { lang: 'de', areas: 'true' },
      NOW,
    );
    expect(bulletins[0]).toMatchObject({
      validFrom: '2026-12-29T23:00:00.000Z',
      validTo: '2026-12-30T22:59:59.000Z',
    });
  });

  it('asks nobody without a map, and for the one the watch names', async () => {
    areas.mockResolvedValue([]);
    const bulletins = service();
    expect(
      await bulletins.list(user, { lang: 'de', areas: 'true' }, NOW),
    ).toEqual({
      regions: [],
      bulletins: [],
      incomplete: false,
    });
    expect(asked).toEqual([]);
    const list = await bulletins.list(
      user,
      { lang: 'de', areas: 'true', bbox: HERE },
      NOW,
    );
    expect(list.regions).toHaveLength(1);
  });

  it('leaves the maps out for a map in the app, for a coach too', async () => {
    areas.mockResolvedValue([{ bbox: [11.6, 47.4, 11.7, 47.5] }]);
    const list = await service().list(
      {} as AuthUser,
      { lang: 'de', areas: 'false', bbox: HERE },
      NOW,
    );
    expect(list.regions.map(({ id }) => id)).toEqual(['DE-BY-30']);
    expect(areas).not.toHaveBeenCalled();
    await expect(
      service().list({} as AuthUser, { lang: 'de', areas: 'true' }, NOW),
    ).rejects.toThrow('Only an athlete');
  });

  it('finds the regions a rectangle shares ground with', () => {
    const region = [square(0, 0, 10, 10), square(4, 4, 6, 6)];
    expect(isInRegion(region, 1, 1)).toBe(true);
    expect(isInRegion(region, 5, 5)).toBe(false);
    expect(regionTouches(region, [1, 1, 2, 2])).toBe(true);
    expect(regionTouches(region, [-5, -5, 15, 15])).toBe(true);
    expect(regionTouches(region, [-1, 5, 1, 5.1])).toBe(true);
    expect(regionTouches(region, [4.5, 4.5, 5.5, 5.5])).toBe(false);
    expect(regionTouches(region, [11, 0, 12, 10])).toBe(false);
  });

  it('draws a border with fewer points in the same place', () => {
    const ring: Ring = Array.from({ length: 401 }, (_, i) => {
      const angle = (i / 400) * 2 * Math.PI;
      return [11 + 0.2 * Math.cos(angle), 47 + 0.1 * Math.sin(angle)];
    });
    ring[400] = ring[0];
    const simple = simplifyRing(ring);
    expect(simple.length).toBeLessThan(80);
    expect(simple[0]).toEqual(simple[simple.length - 1]);
    for (const [x, y] of ring) {
      expect(
        isInRegion([simple], 11 + (x - 11) * 0.99, 47 + (y - 47) * 0.99),
      ).toBe(true);
      expect(
        isInRegion([simple], 11 + (x - 11) * 1.01, 47 + (y - 47) * 1.01),
      ).toBe(false);
    }
  });

  it('changes nothing of the words', () => {
    expect(plain('A <b>b</b><br/> <br/> c &amp; d > 2400 m < 3')).toBe(
      'A b\n\nc & d > 2400 m < 3',
    );
    expect(plain(null)).toBe('');
  });
});
