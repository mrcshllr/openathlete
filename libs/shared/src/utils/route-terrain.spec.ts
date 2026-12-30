import { describe, expect, it } from 'vitest';

import { summarizeRouteTerrain } from './route-terrain';

describe('route terrain', () => {
  it('adds up each class and finds its stretches', () => {
    const distance = [0, 25, 50, 75, 100, 125, 150];
    const summary = summarizeRouteTerrain(distance, [
      10,
      30,
      34.9,
      35,
      41,
      null,
      29.9,
    ]);
    expect(summary.metres).toEqual({ 30: 50, 35: 25, 40: 25 });
    expect(summary.unknown).toBe(25);
    expect(summary.steepest).toBe(41);
    expect(summary.stretches).toEqual([
      { from: 30, range: [1, 2] },
      { from: 35, range: [3, 3] },
      { from: 40, range: [4, 4] },
    ]);
  });

  it('claims nothing without heights', () => {
    const summary = summarizeRouteTerrain([0, 25, 50], [null, null, null]);
    expect(summary).toEqual({
      metres: { 30: 0, 35: 0, 40: 0 },
      unknown: 50,
      steepest: null,
      stretches: [],
    });
  });

  it('starts a new stretch behind flat ground', () => {
    const { stretches } = summarizeRouteTerrain([0, 25, 50], [36, 5, 36]);
    expect(stretches).toEqual([
      { from: 35, range: [0, 0] },
      { from: 35, range: [2, 2] },
    ]);
  });
});
