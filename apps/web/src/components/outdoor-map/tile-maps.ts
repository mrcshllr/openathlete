import type { AppMapOverlay } from '@openathlete/shared';

import type { MapRegion } from './map-regions';

/**
 * The maps other than OpenStreetMap's own come from hosts the build has to
 * allow: without VITE_OUTDOOR_MAPS=true nothing asks them, and there is
 * nothing to choose.
 */
export const outdoorMapsEnabled = () =>
  import.meta.env.VITE_OUTDOOR_MAPS === 'true';

export interface TileMap {
  /** One layer over the other: a base, and its names */
  urls: string[];
  attribution: string;
  maxNativeZoom: number;
  subdomains?: string;
}

const link = (href: string, text: string) => `<a href="${href}">${text}</a>`;

export const OSM = `&copy; ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}`;

export const STREETS: TileMap = {
  urls: ['https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'],
  attribution: OSM,
  maxNativeZoom: 19,
};

/** Paths and contour lines everywhere */
export const TOPO: TileMap = {
  urls: ['https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png'],
  attribution: `${OSM}, SRTM | ${link('https://opentopomap.org', 'OpenTopoMap')} (CC-BY-SA)`,
  maxNativeZoom: 17,
};

const CC_BY = link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0');

export const OFFICIAL_MAPS: Record<MapRegion, TileMap> = {
  bavaria: {
    urls: [
      'https://wmtsod{s}.bayernwolke.de/wmts/by_amtl_karte/smerc/{z}/{x}/{y}',
    ],
    subdomains: '123456789',
    attribution:
      '&copy; Datenquellen: Bayerische Vermessungsverwaltung, GeoBasis-DE / BKG 2021/2023 &ndash; Daten verändert',
    maxNativeZoom: 17,
  },
  tyrol: {
    urls: [
      'https://wmts.kartetirol.at/gdi_summer/{z}/{x}/{y}.png',
      'https://wmts.kartetirol.at/gdi_nomenklatur/{z}/{x}/{y}.png',
    ],
    attribution: `Datenquelle: Land Tirol &ndash; ${link('https://data.tirol.gv.at', 'data.tirol.gv.at')} (${CC_BY}), ${OSM}, Sentinel-2 cloudless von EOX`,
    maxNativeZoom: 18,
  },
  austria: {
    urls: [
      'https://mapsneu.wien.gv.at/basemap/geolandbasemap/normal/google3857/{z}/{y}/{x}.png',
    ],
    attribution: `Datenquelle: ${link('https://www.basemap.at', 'basemap.at')} (${CC_BY})`,
    maxNativeZoom: 19,
  },
  switzerland: {
    urls: [
      'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg',
    ],
    attribution: `&copy; ${link('https://www.swisstopo.admin.ch', 'swisstopo')}`,
    maxNativeZoom: 18,
  },
  southTyrol: {
    urls: [
      'https://geoservices.buergernetz.bz.it/mapproxy/root/wmts/p_bz-BaseMap:Basemap-Standard/EPSG_3857/{z}/{x}/{y}.jpeg',
    ],
    attribution: 'Autonome Provinz Bozen &ndash; Südtirol (CC0)',
    maxNativeZoom: 18,
  },
  france: {
    urls: [
      'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    ],
    attribution: '&copy; IGN &ndash; Géoplateforme (Licence Ouverte)',
    maxNativeZoom: 18,
  },
};

const WAYMARKED = `${link('https://waymarkedtrails.org', 'Waymarked Trails')} (CC-BY-SA)`;

/** Signposted routes, drawn over any map */
export const ROUTE_TILES: Partial<Record<AppMapOverlay, TileMap>> = {
  cycleRoutes: {
    urls: ['https://tile.waymarkedtrails.org/cycling/{z}/{x}/{y}.png'],
    attribution: WAYMARKED,
    maxNativeZoom: 18,
  },
  mtbRoutes: {
    urls: ['https://tile.waymarkedtrails.org/mtb/{z}/{x}/{y}.png'],
    attribution: WAYMARKED,
    maxNativeZoom: 18,
  },
};

export const OWN_MAP_ATTRIBUTION = {
  base: `${OSM}, ${link('https://openfreemap.org', 'OpenFreeMap')}, ${link('https://openmaptiles.org', 'OpenMapTiles')}, ${link('https://mapterhorn.com/attribution', 'Mapterhorn')}`,
  winter: link('https://openskimap.org', 'OpenSkiMap'),
  summer: 'Tiles by OSM US',
};
