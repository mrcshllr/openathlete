import { describe, expect, it } from 'vitest';

import {
  createMapAreaDtoSchema,
  updateMapAreaDtoSchema,
} from '../types/dtos/core/map-area.dto';
import {
  MAX_MAP_AREA_TILES,
  MapBounds,
  mapAreaEstimate,
  mapAreaTiles,
  mapBoundsAlong,
  mapBoundsSize,
} from './map-area';

const garmisch: MapBounds = [10.95, 47.38, 11.22, 47.56];
/** 10 km north from Garmisch, a sample every 100 m */
const line: [number, number][] = Array.from({ length: 101 }, (_, i) => [
  47.49 + (i * 100) / 111_320,
  11.09,
]);

describe('map area', () => {
  it('takes the tiles a rectangle touches', () => {
    expect(mapAreaTiles({ bbox: [0.1, 0.1, 0.2, 0.2] }, 2)).toEqual([
      { z: 2, x: 2, y: 1 },
    ]);
    const tiles = mapAreaTiles({ bbox: garmisch }, 12);
    // 0.088 degrees each: 4 columns; 6.6 km each: 4 or 5 rows
    expect(new Set(tiles.map(({ x }) => x)).size).toBe(4);
    expect([4, 5]).toContain(new Set(tiles.map(({ y }) => y)).size);
  });

  it('follows a route instead of filling what encloses it', () => {
    const strip = mapAreaTiles({ line, width: 1000 }, 14);
    const around = mapAreaTiles({ bbox: mapBoundsAlong(line, 1000) }, 14);
    const keys = new Set(around.map(({ x, y }) => `${x}/${y}`));
    expect(strip.every(({ x, y }) => keys.has(`${x}/${y}`))).toBe(true);
    // Diagonally it is far less
    const diagonal = line.map(([lat], i): [number, number] => [
      lat,
      11 + i * 0.0014,
    ]);
    expect(
      mapAreaTiles({ line: diagonal, width: 500 }, 14).length,
    ).toBeLessThan(
      mapAreaTiles({ bbox: mapBoundsAlong(diagonal, 500) }, 14).length * 0.7,
    );
  });

  it('measures and estimates', () => {
    const { width, height } = mapBoundsSize(garmisch);
    expect(width).toBeCloseTo(20.3, 0);
    expect(height).toBeCloseTo(20, 0);
    // Cut from the package of 2026-12-30 it came to 7.3 MB
    const { bytes } = mapAreaEstimate({ bbox: garmisch });
    expect(bytes / 1e6).toBeGreaterThan(6.5);
    expect(bytes / 1e6).toBeLessThan(8.5);
  });

  it('allows a rectangle of 60 km and refuses more', () => {
    const square = (km: number): MapBounds => {
      const lat = km / 111.32;
      const lon = lat / Math.cos((47.3 * Math.PI) / 180);
      return [11, 47.3 - lat / 2, 11 + lon, 47.3 + lat / 2];
    };
    const parse = (bbox: MapBounds) =>
      createMapAreaDtoSchema.safeParse({ name: 'A', shape: { bbox } });
    expect(parse(square(60)).success).toBe(true);
    expect(mapAreaTiles({ bbox: square(60) }, 14).length).toBeLessThanOrEqual(
      MAX_MAP_AREA_TILES,
    );
    expect(parse(square(62)).success).toBe(false);
    expect(parse([11, 47, 10, 48]).success).toBe(false);
  });

  it('keeps the places in one order, each once', () => {
    expect(
      updateMapAreaDtoSchema.parse({ pois: ['STOP', 'WATER', 'STOP'] }).pois,
    ).toEqual(['WATER', 'STOP']);
    expect(
      createMapAreaDtoSchema.parse({ name: ' A ', shape: { bbox: garmisch } }),
    ).toMatchObject({ name: 'A', pois: ['WATER', 'SUMMIT', 'FOOD', 'STOP'] });
  });
});
