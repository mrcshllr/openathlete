import { MapTileKey } from '@openathlete/shared';

/**
 * The official maps an offline map is made of. Each covers its country and
 * is see-through beyond the border, so that they lie on each other: a route
 * across the border has one map.
 *
 * Both allow what is done here, storing the tiles and handing them on, as
 * long as their source is named:
 *   - Bavaria: DTK25 and its family, CC BY 4.0
 *     https://geodaten.bayern.de/opengeodata/
 *   - Austria: basemap.at, open government data, equal to CC BY 4.0
 *     https://basemap.at/lizenz/
 * OpenTopoMap, which the watch shows without a stored map, does not take
 * downloads in advance.
 */
export interface MapSource {
  id: 'austria' | 'bavaria';
  /** Drawn in this order, the last one on top */
  layer: number;
  url: (tile: MapTileKey) => string;
  /** West, south, east, north: nothing is asked for beyond */
  bounds: [number, number, number, number];
  attribution: string;
}

export const MAP_SOURCES: MapSource[] = [
  {
    id: 'austria',
    layer: 0,
    url: ({ z, x, y }) =>
      `https://mapsneu.wien.gv.at/basemap/geolandbasemap/normal/google3857/${z}/${y}/${x}.png`,
    bounds: [9.52, 46.37, 17.17, 49.03],
    attribution: 'Datenquelle: basemap.at',
  },
  {
    id: 'bavaria',
    layer: 1,
    url: ({ z, x, y }) =>
      `https://wmtsod1.bayernwolke.de/wmts/by_amtl_karte/smerc/${z}/${x}/${y}`,
    bounds: [8.97, 47.26, 13.85, 50.57],
    attribution: '© Bayer. Vermessungsverwaltung · BKG',
  },
];

/** Whether a tile lies within the bounds of a source, at least in part */
export function sourceReaches(source: MapSource, tile: MapTileKey): boolean {
  const count = 2 ** tile.z;
  const longitude = (x: number) => (x / count) * 360 - 180;
  const latitude = (y: number) =>
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / count))) * 180) / Math.PI;
  const [west, south, east, north] = source.bounds;
  return (
    longitude(tile.x) < east &&
    longitude(tile.x + 1) > west &&
    latitude(tile.y + 1) < north &&
    latitude(tile.y) > south
  );
}
