import { describe, expect, it } from 'vitest';

import { packTileKey, routeMapTiles, unpackTileKey } from './route-map';

/** 10 km north from Garmisch, a sample every 100 m */
const line: [number, number][] = Array.from({ length: 101 }, (_, i) => [
  47.49 + (i * 100) / 111_320,
  11.09,
]);

describe('route map tiles', () => {
  it('packs a tile into a number and back', () => {
    for (const tile of [
      { z: 0, x: 0, y: 0 },
      { z: 12, x: 2174, y: 1427 },
      { z: 17, x: 2 ** 17 - 1, y: 2 ** 17 - 1 },
    ]) {
      const key = packTileKey(tile);
      expect(Number.isSafeInteger(key)).toBe(true);
      expect(unpackTileKey(key)).toEqual(tile);
    }
  });

  it('covers the corridor and no more, far zoom levels first', () => {
    const tiles = routeMapTiles(line, 1000, 'normal').map(unpackTileKey);
    expect(new Set(tiles.map(packTileKey)).size).toBe(tiles.length);
    expect(tiles.map(({ z }) => z)).toEqual(
      tiles.map(({ z }) => z).sort((a, b) => a - b),
    );
    // Zoom 16: tiles of 413 m, 2 km wide and 12 km long
    const closest = tiles.filter(({ z }) => z === 16);
    const columns = new Set(closest.map(({ x }) => x)).size;
    const rows = new Set(closest.map(({ y }) => y)).size;
    expect(columns).toBeGreaterThanOrEqual(5);
    expect(columns).toBeLessThanOrEqual(6);
    expect(rows).toBeGreaterThanOrEqual(29);
    expect(rows).toBeLessThanOrEqual(31);
    // The corridor's ends are round: not every corner
    expect(closest.length).toBeLessThan(columns * rows);
  });

  it('adds the closest level to a fine map', () => {
    const normal = routeMapTiles(line, 1000, 'normal');
    const fine = routeMapTiles(line, 1000, 'fine');
    expect(fine.slice(0, normal.length)).toEqual(normal);
    expect(fine.length).toBeGreaterThan(3 * normal.length);
  });

  it('stops early once there are too many', () => {
    const tiles = routeMapTiles(line, 5000, 'fine', 100);
    expect(tiles.length).toBeGreaterThan(100);
    expect(tiles.length).toBeLessThan(400);
  });
});
