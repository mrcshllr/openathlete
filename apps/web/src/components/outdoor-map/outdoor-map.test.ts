import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RegionShape } from '@openathlete/shared';

import { MAP_REGIONS, regionOf } from './map-regions';
import outlines from './region-outlines.json';
import { gradientParts } from './route-gradient';
import { SkiRuns, rangeReader } from './ski-runs';
import { slopePixels } from './slope-tiles';
import { OFFICIAL_MAPS, ROUTE_TILES } from './tile-maps';

const regions = new Map(
  MAP_REGIONS.map((region) => [region, new RegionShape(outlines[region])]),
);

afterEach(() => void vi.unstubAllGlobals());

describe('official maps', () => {
  it.each([
    ['bavaria', [47.49, 11.1]],
    ['tyrol', [47.27, 11.39]],
    ['austria', [47.41, 13.6]],
    ['switzerland', [46.62, 8.04]],
    ['southTyrol', [46.67, 11.16]],
    ['france', [45.92, 6.87]],
    [null, [45.46, 9.19]],
  ] as const)('finds that of %s', (region, point) => {
    expect(regionOf(regions, [point])).toBe(region);
  });

  it('allows a short way over the border, not a long one', () => {
    const track = (abroad: number) =>
      Array.from({ length: 100 }, (_, i): [number, number] =>
        i < abroad ? [45.46, 9.19] : [47.49, 11.1],
      );
    expect(regionOf(regions, track(8))).toBe('bavaria');
    expect(regionOf(regions, track(30))).toBeNull();
  });

  it('credits each', () => {
    for (const { attribution, urls } of [
      ...Object.values(OFFICIAL_MAPS),
      ...Object.values(ROUTE_TILES),
    ]) {
      expect(attribution).not.toBe('');
      expect(urls.every((url) => url.startsWith('https://'))).toBe(true);
    }
  });
});

describe('gradient of the track', () => {
  // About 11 m from point to point
  const latlng = Array.from({ length: 200 }, (_, i) => [47 + i * 1e-4, 11]);

  it('tells flat, climbing and descending apart', () => {
    const altitude = latlng.map((_, i) =>
      i < 70 ? 800 : i < 130 ? 800 + (i - 70) * 1.2 : 872 - (i - 130),
    );
    const parts = gradientParts(latlng, altitude);
    expect(parts[0]).toMatchObject({
      level: 0,
      range: [0, expect.any(Number)],
    });
    expect(Math.max(...parts.map(({ level }) => level))).toBe(3);
    expect(parts.at(-1)).toMatchObject({ level: 0 });
    // Each goes on where the one before ends
    parts.slice(1).forEach(({ range }, i) => {
      expect(range[0]).toBe(parts[i].range[1]);
    });
    expect(parts.at(-1)?.range[1]).toBe(199);
  });

  it('is left out without the altitudes', () => {
    expect(gradientParts(latlng, undefined)).toEqual([]);
    expect(gradientParts(latlng, [1, 2])).toEqual([]);
  });
});

describe('slope tiles', () => {
  const size = 32;
  const zoom = 12;
  const y = 1430;
  const metres =
    (40_075_016 *
      Math.cos(Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 4096))))) /
    4096 /
    size;
  const plane = (degrees: number) => {
    const pixels = new Uint8ClampedArray(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const height =
        1000 + (i % size) * metres * Math.tan((degrees * Math.PI) / 180);
      pixels[i * 4] = Math.floor(height / 256);
      pixels[i * 4 + 1] = Math.floor(height % 256);
      pixels[i * 4 + 2] = Math.floor((height % 1) * 256);
    }
    return [...slopePixels(pixels, size, zoom, y).slice(0, 4)];
  };

  it('colours from 30 degrees on, by class', () => {
    expect(plane(27)).toEqual([0, 0, 0, 0]);
    expect(plane(32)).toEqual([0xf7, 0xe2, 0x1e, 255]);
    expect(plane(37)).toEqual([0xf6, 0x8a, 0x1e, 255]);
    expect(plane(42)).toEqual([0xde, 0x14, 0x50, 255]);
  });
});

describe('ski runs', () => {
  const file = readFileSync(`${import.meta.dirname}/ski-runs.bin`);
  const garmisch = { west: 11.0, south: 47.4, east: 11.1, north: 47.48 };

  const serve = (ranges: boolean) =>
    vi.fn((_: string, { headers }: { headers: { Range: string } }) => {
      const [start, end] = headers.Range.slice(6).split('-').map(Number);
      return Promise.resolve(
        ranges
          ? new Response(new Uint8Array(file.subarray(start, end + 1)), {
              status: 206,
            })
          : new Response(new Uint8Array(file)),
      );
    });

  it.each([true, false])(
    'reads those in sight (ranges: %s)',
    async (ranges) => {
      const fetched = serve(ranges);
      vi.stubGlobal('fetch', fetched);
      const runs = new SkiRuns(rangeReader('runs'));
      const found = await runs.within(garmisch);
      expect(new Set(found.map(({ properties }) => properties.use))).toEqual(
        new Set([0, 1, 2]),
      );
      const [lng, lat] = found[0].geometry.coordinates[0];
      expect(lng).toBeCloseTo(11, -1);
      expect(lat).toBeCloseTo(47.4, 0);
      // Nothing is read twice, and not the whole file unless it must be
      const calls = fetched.mock.calls.length;
      await runs.within(garmisch);
      expect(fetched).toHaveBeenCalledTimes(calls);
    },
  );

  it('tries again after a failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const runs = new SkiRuns(rangeReader('runs'));
    await expect(runs.within(garmisch)).rejects.toThrow('offline');
    vi.stubGlobal('fetch', serve(true));
    expect((await runs.within(garmisch)).length).toBeGreaterThan(10);
  });
});
