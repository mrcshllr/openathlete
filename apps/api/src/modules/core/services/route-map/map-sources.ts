import { MapTileKey, RegionShape } from '@openathlete/shared';

import outlines from './region-outlines.json';

/**
 * The official maps an offline map is made of. Those of Austria and Bavaria
 * are see-through beyond the border, so that they lie on each other: a route
 * across the border has one map. The others show the land beyond as well or
 * cover it in white, so they lie at the bottom, and only squares that reach
 * into the country are asked for.
 *
 * All allow what is done here, storing the tiles and handing them on, as
 * long as their source is named:
 *   - Bavaria: DTK25 and its family, CC BY 4.0
 *     https://geodaten.bayern.de/opengeodata/
 *   - Austria: basemap.at, open government data, equal to CC BY 4.0
 *     https://basemap.at/lizenz/
 *   - South Tyrol: CC0, geoservices.buergernetz.bz.it
 *   - Switzerland: free geodata of swisstopo, with its source
 *     https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices
 *   - France: IGN, Licence Ouverte, https://geoservices.ign.fr/cgu-licences
 * Tyrol has a finer map of its own (data.tirol.gv.at), but Austria's covers
 * it already. OpenTopoMap, which the watch shows without a stored map, does
 * not take downloads in advance.
 */
export interface MapSource {
  id: 'austria' | 'bavaria' | 'southTyrol' | 'switzerland' | 'france';
  /**
   * What the watch files the picture under; it knows their order
   * (OfflineMaps.swift). An older watch app reads the layers 0 and 1 only.
   */
  layer: number;
  url: (tile: MapTileKey) => string;
  /** West, south, east, north: nothing is asked for beyond */
  bounds: [number, number, number, number];
  /** Where the map is not see-through beyond the border */
  shape?: RegionShape;
  attribution: string;
}

export const MAP_SOURCES: MapSource[] = [
  {
    id: 'france',
    layer: 4,
    url: ({ z, x, y }) =>
      `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`,
    bounds: [-5.2, 41.3, 9.6, 51.1],
    shape: new RegionShape(outlines.france),
    attribution: '© IGN',
  },
  {
    id: 'switzerland',
    layer: 3,
    url: ({ z, x, y }) =>
      `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/${z}/${x}/${y}.jpeg`,
    bounds: [5.95, 45.8, 10.5, 47.82],
    shape: new RegionShape(outlines.switzerland),
    attribution: '© swisstopo',
  },
  {
    id: 'southTyrol',
    layer: 2,
    url: ({ z, x, y }) =>
      `https://geoservices.buergernetz.bz.it/mapproxy/root/wmts/p_bz-BaseMap:Basemap-Standard/EPSG_3857/${z}/${x}/${y}.jpeg`,
    bounds: [10.38, 46.21, 12.48, 47.1],
    shape: new RegionShape(outlines.southTyrol),
    attribution: 'Autonome Provinz Bozen',
  },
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
  const box = [
    longitude(tile.x),
    latitude(tile.y + 1),
    longitude(tile.x + 1),
    latitude(tile.y),
  ] as const;
  return (
    box[0] < east &&
    box[2] > west &&
    box[1] < north &&
    box[3] > south &&
    (source.shape?.touches(box) ?? true)
  );
}
