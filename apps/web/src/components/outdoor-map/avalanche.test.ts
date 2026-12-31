import { describe, expect, it, vi } from 'vitest';

import type { AvalancheBulletinDto } from '@openathlete/shared';

import {
  avalancheSlopes,
  avalancheState,
  dangerOf,
  regionReports,
} from './avalanche-report';
import { TILE, avalanchePixels, groundOf, sectorOf } from './avalanche-tiles';

const bulletin = (
  day: number,
  change: Partial<AvalancheBulletinDto> = {},
): AvalancheBulletinDto => ({
  id: `${day}`,
  regionIds: ['AT-07-04'],
  publishedAt: new Date(2026, 11, day - 1, 17).toISOString(),
  validFrom: new Date(2026, 11, day - 1, 17).toISOString(),
  validTo: new Date(2026, 11, day, 17).toISOString(),
  source: { name: 'Tirol', website: 'https://lawinen.report', license: null },
  dangerRatings: [{ level: 3, lower: null, upper: null, period: 'all_day' }],
  problems: [
    {
      kind: 'wind_slab',
      aspects: ['N', 'NE'],
      lower: '2000',
      upper: null,
      period: 'all_day',
    },
  ],
  highlights: '',
  activity: '',
  snowpack: '',
  tendency: '',
  ...change,
});
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour);
const stateAt = (days: number[], now: Date) =>
  avalancheState(
    days.map((day) => bulletin(day)),
    'AT-07-04',
    now,
  );

describe('which bulletin counts', () => {
  it('is the valid one, whatever else there is', () => {
    expect(stateAt([28, 29, 30, 31], at(30))).toMatchObject({
      kind: 'valid',
      bulletin: { id: '30' },
    });
    // Published for tomorrow, and valid from this evening on
    expect(stateAt([30, 31], at(30, 18))).toMatchObject({
      kind: 'valid',
      bulletin: { id: '31' },
    });
  });

  it('is else the last one, of the day before yesterday at most', () => {
    expect(stateAt([28], at(28, 18))).toMatchObject({ kind: 'old', days: 0 });
    expect(stateAt([27, 28], at(29))).toMatchObject({
      kind: 'old',
      days: 1,
      bulletin: { id: '28' },
    });
    expect(stateAt([28], at(30, 23))).toMatchObject({ kind: 'old', days: 2 });
    expect(stateAt([28], at(31, 0))).toEqual({ kind: 'none' });
  });

  it('is never one of tomorrow, nor of another region', () => {
    expect(stateAt([31], at(30))).toEqual({ kind: 'none' });
    expect(avalancheState([bulletin(30)], 'AT-07-05', at(30))).toEqual({
      kind: 'none',
    });
  });

  it('is the corrected one of two', () => {
    const corrected = bulletin(30, {
      id: 'corrected',
      publishedAt: at(30, 8).toISOString(),
    });
    expect(
      avalancheState([bulletin(30), corrected], 'AT-07-04', at(30)),
    ).toMatchObject({ bulletin: { id: 'corrected' } });
  });
});

describe('avalanche slopes', () => {
  // North of Innsbruck: tile 2173/1428 at zoom 12
  const [zoom, x, y] = [12, 2173, 1428];
  const metres = 13;
  /** Ground at one steepness, falling to the north where `south` is positive */
  const ground = (east: number, south: number, height = 2500) => {
    const size = 512;
    const input = new Uint8ClampedArray(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const here =
        32768 +
        height +
        (((i % size) - 256) * east + (Math.floor(i / size) - 256) * south) *
          metres;
      input[i * 4] = Math.floor(here / 256);
      input[i * 4 + 1] = Math.floor(here % 256);
      input[i * 4 + 2] = Math.floor((here % 1) * 256);
    }
    return groundOf(input, size, zoom, y);
  };
  const everywhere = {
    id: 'AT-07-04',
    name: 'Karwendel',
    rings: [
      [
        [5, 40],
        [20, 40],
        [20, 50],
        [5, 50],
        [5, 40],
      ] as [number, number][],
    ],
  };
  const slopes = (now: Date) =>
    avalancheSlopes(
      regionReports(
        { regions: [everywhere], bulletins: [bulletin(30)], incomplete: false },
        now,
      ),
    );
  /** The colours in the middle of a tile */
  const colors = async (
    of: ReturnType<typeof ground>,
    now = at(30),
    tile = [zoom, x, y],
  ) => {
    const pixels = await avalanchePixels(
      slopes(now).parts,
      tile[0],
      tile[1],
      tile[2],
      () => Promise.resolve(of),
    );
    const found = new Set<string>();
    for (let i = 0; i < 16; i++)
      found.add(
        pixels!
          .subarray((256 * TILE + 256 + i) * 4, (256 * TILE + 256 + i) * 4 + 3)
          .toString(),
      );
    return [...found];
  };
  const RED = '193,18,31';
  const GREY = '51,54,59';
  const PALE = '245,194,66';

  it('knows where a slope falls to', () => {
    expect(sectorOf(0, 1)).toBe(0);
    expect(sectorOf(-1, 0)).toBe(2);
    expect(sectorOf(0, -1)).toBe(4);
    expect(sectorOf(1, 0)).toBe(6);
  });

  it('are hatched where the bulletin names them', async () => {
    expect(await colors(ground(0, 0.7))).toEqual([RED]);
    // To the south, and to the north but too low
    expect(await colors(ground(0, -0.7))).toEqual([PALE]);
    expect(await colors(ground(0, 0.7, 1500))).toEqual([PALE]);
    // 27 degrees
    expect(await colors(ground(0, 0.5))).toEqual(['0,0,0']);
  });

  it('are grey once it is over, and gone once it is too old', async () => {
    expect(await colors(ground(0, 0.7), at(31))).toEqual([GREY]);
    expect(slopes(new Date(2027, 0, 2, 12)).parts).toEqual([]);
    expect(slopes(at(30)).signature).toBe(slopes(at(30, 14)).signature);
    expect(slopes(at(30)).signature).not.toBe(slopes(at(31)).signature);
  });

  it.each([
    ['closer up', [14, x * 4 + 3, y * 4 + 1], [[x, y]]],
    [
      'further out',
      [11, (x - 1) / 2, y / 2],
      [
        [x - 1, y],
        [x, y],
        [x - 1, y + 1],
        [x, y + 1],
      ],
    ],
  ])('take the same heights %s', async (_, [z, column, row], expected) => {
    const load = vi.fn(() => Promise.resolve(ground(0, 0.7, 5000)));
    const pixels = await avalanchePixels(
      slopes(at(30)).parts,
      z,
      column,
      row,
      load,
    );
    expect(load.mock.calls).toEqual(expected);
    expect([...pixels!.subarray(0, 3)].toString()).toBe(RED);
  });

  it('are left out where no region is', async () => {
    const load = vi.fn();
    expect(await avalanchePixels(slopes(at(30)).parts, 12, 0, 0, load)).toBe(
      null,
    );
    expect(load).not.toHaveBeenCalled();
  });

  it('take the end of the tree line that warns of more', () => {
    const problem = bulletin(30).problems[0];
    expect(dangerOf({ ...problem, lower: 'treeline' })?.lower).toBe(1600);
    expect(dangerOf({ ...problem, upper: 'treeline' })?.upper).toBe(2200);
    // Not understood: everywhere
    expect(dangerOf({ ...problem, lower: '?', aspects: [] })).toEqual({
      lower: -Infinity,
      upper: Infinity,
      sectors: Array(8).fill(true),
    });
    expect(
      dangerOf({
        ...problem,
        kind: 'no_distinct_avalanche_problem',
        aspects: [],
      }),
    ).toBeNull();
  });
});
