import { describe, expect, it } from 'vitest';

import { MapBounds, mapBoundsSize } from '@openathlete/shared';

import {
  boundsAround,
  centerOf,
  cornerOf,
  dragCorner,
  moveBounds,
} from './area-bounds';

const area = boundsAround([47.5, 11.1]);

describe('the rectangle of a map area', () => {
  it('is 20 km wide at first and keeps its size when moved', () => {
    for (const bounds of [area, moveBounds(area, [46.8, 12])]) {
      expect(mapBoundsSize(bounds).width).toBeCloseTo(20, 1);
      expect(mapBoundsSize(bounds).height).toBeCloseTo(20, 1);
    }
    const [latitude, longitude] = centerOf(moveBounds(area, [46.8, 12]));
    expect(latitude).toBeCloseTo(46.8);
    expect(longitude).toBeCloseTo(12);
  });

  it('follows a corner while the opposite one stays', () => {
    const next = dragCorner(area, 1, [47.7, 11.4]);
    expect(cornerOf(next, 3)).toEqual(cornerOf(area, 3));
    expect(cornerOf(next, 1)[0]).toBeCloseTo(47.7);
    expect(cornerOf(next, 1)[1]).toBeCloseTo(11.4);
  });

  it.each([0, 1, 2, 3] as const)('stops corner %i at both limits', (corner) => {
    const center = centerOf(area);
    const [latitude, longitude] = cornerOf(area, corner);
    const beyond = (factor: number): MapBounds =>
      dragCorner(area, corner, [
        center[0] + (latitude - center[0]) * factor,
        center[1] + (longitude - center[1]) * factor,
      ]);
    for (const [bounds, km] of [
      [beyond(50), 60],
      [beyond(-50), 2],
    ] as const) {
      expect(mapBoundsSize(bounds).width).toBeCloseTo(km, 1);
      expect(mapBoundsSize(bounds).height).toBeCloseTo(km, 1);
    }
  });
});
