import { MapTileKey } from '@openathlete/shared';

import { MAP_SOURCES, sourceReaches } from './map-sources';

/** The tile of the web grid a place lies in */
const tileAt = (lat: number, lng: number, z: number): MapTileKey => {
  const count = 2 ** z;
  return {
    z,
    x: Math.floor(((lng + 180) / 360) * count),
    y: Math.floor(
      ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * count,
    ),
  };
};

const reaching = (lat: number, lng: number, z = 16) =>
  MAP_SOURCES.filter((source) =>
    sourceReaches(source, tileAt(lat, lng, z)),
  ).map(({ id }) => id);

describe('official map sources', () => {
  it("asks each country's map inside its border only", () => {
    expect(reaching(46.62, 8.04)).toEqual(['switzerland']);
    expect(reaching(45.92, 6.87)).toEqual(['france']);
    // Austria's box reaches over South Tyrol, where its map is see-through
    expect(reaching(46.67, 11.16)).toEqual(['southTyrol', 'austria']);
    expect(reaching(47.27, 11.39)).toEqual(['austria', 'bavaria']);
    expect(reaching(45.46, 9.19)).toEqual([]);
  });

  it('asks both on the border', () => {
    // The Col Ferret area, where Switzerland and France meet
    expect(reaching(45.92, 7.04, 11)).toEqual(['france', 'switzerland']);
  });

  it('keeps the layers of an older watch app, and none twice', () => {
    const layers = Object.fromEntries(
      MAP_SOURCES.map(({ id, layer }) => [id, layer]),
    );
    expect(layers).toMatchObject({ austria: 0, bavaria: 1 });
    expect(new Set(Object.values(layers)).size).toBe(MAP_SOURCES.length);
  });
});
