import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  LineLayerSpecification,
  SourceSpecification,
  StyleSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl';

import type { AppMap, AppMapOverlay } from '@openathlete/shared';

import {
  AVALANCHE_MAX_ZOOM,
  AVALANCHE_ZOOM,
  avalancheTiles,
} from './avalanche-tile-url';

export const OWN_MAPS = ['summer', 'winter', 'bike'] as const;
export type OwnMap = (typeof OWN_MAPS)[number];

export const isOwnMap = (map: AppMap): map is OwnMap =>
  OWN_MAPS.some((own) => own === map);

export const TERRAIN = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';

interface Theme {
  ground: string;
  wood: string;
  grass: string;
  rock: string;
  town: string;
  water: string;
  contour: string;
  contourOpacity: number;
  ink: string;
  shadow: string;
  relief: number;
  major: string;
  roadEdge: string;
  building: string;
  huts: string;
}

const THEMES: Record<OwnMap, Theme> = {
  summer: {
    ground: '#f3f1e4',
    wood: '#cfe0b4',
    grass: '#e6ecc8',
    rock: '#dedad0',
    town: '#e9e4da',
    water: '#8ec5e0',
    contour: '#a5794a',
    contourOpacity: 0.7,
    ink: '#2d3420',
    shadow: '#46502e',
    relief: 0.5,
    major: '#fbe9b4',
    roadEdge: '#b9b2a0',
    building: '#cfc7ba',
    huts: '#8a2a10',
  },
  winter: {
    ground: '#ffffff',
    wood: '#dde7e4',
    grass: '#fafcfd',
    rock: '#e3e6ea',
    town: '#eceef1',
    water: '#b5d3e6',
    contour: '#8fa3b8',
    contourOpacity: 0.7,
    ink: '#1d3048',
    shadow: '#33506f',
    relief: 0.32,
    major: '#f3f5f7',
    roadEdge: '#c3cad3',
    building: '#c9ced6',
    huts: '#8a1538',
  },
  bike: {
    ground: '#f5f5f1',
    wood: '#dfe8d8',
    grass: '#eef1e6',
    rock: '#e6e4df',
    town: '#e8e6e2',
    water: '#a9d0e6',
    contour: '#c9bda9',
    contourOpacity: 0.5,
    ink: '#26292b',
    shadow: '#5c6058',
    relief: 0.3,
    major: '#ffffff',
    roadEdge: '#5b6165',
    building: '#cfc7ba',
    huts: '#8a2a10',
  },
};

/** The layers of each overlay. What is not here is always seen. */
export const OVERLAY_LAYERS: Partial<Record<AppMapOverlay, string[]>> = {
  contours: ['contour', 'contour-label'],
  huts: ['hut'],
  trails: ['trail'],
  nordic: ['nordic'],
  skiTours: ['ski-tour'],
  slope: ['slope'],
  avalanche: ['avalanche'],
  pistes: ['piste'],
  lifts: ['lift', 'lift-mark'],
  unpaved: ['unpaved-path', 'unpaved-track'],
  cafes: ['cafe'],
};

export interface OwnMapWords {
  /** Two letters: which of a place's names is shown, if it has one */
  language: string;
  cafe: string;
  bikeShop: string;
  bakery: string;
  water: string;
  hut: string;
}

/** An expression as MapLibre reads it: its own types need a tuple each time */
const ex = (...parts: unknown[]) => parts as unknown as ExpressionSpecification;
const where = (...parts: unknown[]) => parts as unknown as FilterSpecification;

const classes = (...names: string[]) =>
  where('in', ['get', 'class'], ['literal', names]);
const kinds = (...names: string[]) =>
  where('in', ['get', 'subclass'], ['literal', names]);
/** The width of a line zoomed out and zoomed in */
const width = (far: number, near: number) =>
  ex('interpolate', ['exponential', 1.5], ['zoom'], 11, far, 16, near);

type LinePaint = LineLayerSpecification['paint'];
type LineLayout = LineLayerSpecification['layout'];
const ROUND: LineLayout = { 'line-cap': 'round', 'line-join': 'round' };

const PAVED = where('==', ['get', 'surface'], 'paved');
const ABOVE_GROUND = where('!=', ['get', 'brunnel'], 'tunnel');

const fill = (
  id: string,
  layer: string,
  color: string,
  filter?: FilterSpecification,
): LayerSpecification => ({
  id,
  type: 'fill',
  source: 'base',
  'source-layer': layer,
  ...(filter && { filter }),
  paint: { 'fill-color': color, 'fill-antialias': false },
});

const line = (
  id: string,
  layer: string,
  filter: FilterSpecification,
  paint: LinePaint,
  layout: LineLayout = ROUND,
): LayerSpecification => ({
  id,
  type: 'line',
  source: 'base',
  'source-layer': layer,
  filter,
  layout,
  paint,
});

const road = (
  id: string,
  filter: FilterSpecification,
  paint: LinePaint,
  layout?: LineLayout,
) => line(id, 'transportation', filter, paint, layout);

const skiRun = (
  id: string,
  use: number,
  paint: LinePaint,
  layout: LineLayout = { 'line-join': 'round' },
): LayerSpecification => ({
  id,
  type: 'line',
  source: 'ski',
  filter: where('==', ['get', 'use'], use),
  layout,
  paint,
});

function ways(kind: OwnMap): LayerSpecification[] {
  switch (kind) {
    case 'summer':
      return [
        road('track', classes('track'), {
          'line-color': '#8a7350',
          'line-width': width(0.7, 2.6),
          'line-dasharray': [5, 2],
        }),
        road('path', classes('path'), {
          'line-color': '#7d3b1b',
          'line-width': width(0.7, 2),
          'line-dasharray': [2.5, 2],
        }),
        {
          id: 'trail',
          type: 'line',
          source: 'trails',
          'source-layer': 'trail',
          filter: where('has', 'sac_scale'),
          layout: { 'line-join': 'round' },
          paint: {
            // Yellow T1, red T2 and T3, blue from T4 on
            'line-color': ex(
              'match',
              ['get', 'sac_scale'],
              ['strolling', 'hiking'],
              '#e0a800',
              ['mountain_hiking', 'demanding_mountain_hiking'],
              '#d42a1e',
              '#1857b8',
            ),
            'line-width': width(1.4, 3.6),
            'line-dasharray': [3, 1],
          },
        },
      ];
    case 'winter':
      return [
        road('path', classes('path', 'track'), {
          'line-color': '#9aa8b7',
          'line-width': width(0.4, 1.2),
        }),
        skiRun(
          'piste',
          0,
          {
            'line-color': ex(
              'match',
              ['get', 'difficulty'],
              1,
              '#2f7de1',
              2,
              '#e0332e',
              3,
              '#222222',
              '#8894a3',
            ),
            'line-width': width(1.6, 6),
            'line-opacity': 0.55,
          },
          ROUND,
        ),
        skiRun('nordic', 1, {
          'line-color': '#0f7d58',
          'line-width': width(1.4, 3.6),
          'line-dasharray': [3, 1.4],
        }),
        skiRun('ski-tour', 2, {
          'line-color': '#0b3fc4',
          'line-width': width(1.2, 3),
          'line-dasharray': [3, 2],
        }),
        road('lift', classes('aerialway'), {
          'line-color': '#27323f',
          'line-width': 1.3,
        }),
        road(
          'lift-mark',
          classes('aerialway'),
          {
            'line-color': '#27323f',
            'line-width': 5,
            'line-dasharray': [0.25, 4],
          },
          {},
        ),
      ];
    case 'bike': {
      const sideways = classes('path', 'track', 'minor');
      return [
        road(
          'unpaved-path',
          where('all', classes('path'), ['==', ['get', 'surface'], 'unpaved']),
          {
            'line-color': '#b79f80',
            'line-width': width(0.5, 1.4),
            'line-dasharray': [2, 2],
          },
        ),
        road('unpaved-track', where('all', classes('track'), ['!', PAVED]), {
          'line-color': '#a8671f',
          'line-width': width(1.2, 4),
          'line-dasharray': [2.4, 1.2],
        }),
        road('paved-edge', where('all', sideways, PAVED), {
          'line-color': '#3d6f8e',
          'line-width': width(1.6, 6),
        }),
        road('paved', where('all', sideways, PAVED), {
          'line-color': '#ffffff',
          'line-width': width(0.6, 3.4),
        }),
      ];
    }
  }
}

/**
 * The look of the maps drawn in the app, after the author's FIT File Studio.
 * The track is Leaflet's and not part of it.
 */
export function ownMapStyle(
  kind: OwnMap,
  overlays: readonly AppMapOverlay[],
  words: OwnMapWords,
  contourTiles: string,
): StyleSpecification {
  const theme = THEMES[kind];
  const isBike = kind === 'bike';
  const isWinter = kind === 'winter';
  const major = classes(
    'motorway',
    'trunk',
    'primary',
    'secondary',
    'tertiary',
  );
  const name = ['coalesce', ['get', `name:${words.language}`], ['get', 'name']];
  const label = (
    id: string,
    layer: string,
    filter: FilterSpecification | undefined,
    text: ExpressionSpecification,
    size: number | ExpressionSpecification,
    color: string,
    font: 'Regular' | 'Bold' | 'Italic',
    layout: SymbolLayerSpecification['layout'] = {},
    paint: SymbolLayerSpecification['paint'] = {},
  ): LayerSpecification => ({
    id,
    type: 'symbol',
    source: 'base',
    'source-layer': layer,
    ...(filter && { filter }),
    layout: {
      'text-field': text,
      'text-size': size,
      'text-font': [`Noto Sans ${font}`],
      'text-max-width': 7,
      ...layout,
    },
    paint: {
      'text-color': color,
      'text-halo-color': theme.ground,
      'text-halo-width': 1.6,
      ...paint,
    },
  });

  const layers: LayerSpecification[] = [
    {
      id: 'ground',
      type: 'background',
      paint: { 'background-color': theme.ground },
    },
    fill(
      'town',
      'landuse',
      theme.town,
      classes('residential', 'commercial', 'industrial', 'retail'),
    ),
    fill('grass', 'landcover', theme.grass, classes('grass')),
    fill('wood', 'landcover', theme.wood, classes('wood')),
    fill('rock', 'landcover', theme.rock, classes('rock', 'sand')),
    fill('ice', 'landcover', '#d8ecf5', classes('ice')),
    {
      id: 'slope',
      type: 'raster',
      source: 'slope',
      minzoom: 10,
      paint: { 'raster-opacity': 0.62 },
    },
    {
      id: 'relief',
      type: 'hillshade',
      source: 'terrain',
      paint: {
        'hillshade-exaggeration': theme.relief,
        'hillshade-shadow-color': theme.shadow,
        'hillshade-accent-color': theme.shadow,
      },
    },
    {
      // Over the shading, which turns its yellow into brown
      id: 'avalanche',
      type: 'raster',
      source: 'avalanche',
      minzoom: AVALANCHE_ZOOM,
      paint: { 'raster-fade-duration': 0 },
    },
    {
      id: 'contour',
      type: 'line',
      source: 'contours',
      'source-layer': 'contours',
      paint: {
        'line-color': theme.contour,
        'line-opacity': theme.contourOpacity,
        'line-width': ex('match', ['get', 'level'], 1, 1.1, 0.5),
      },
    },
    fill('water', 'water', theme.water, ABOVE_GROUND),
    line('stream', 'waterway', ABOVE_GROUND, {
      'line-color': theme.water,
      'line-width': width(0.6, 2.5),
    }),
    fill('building', 'building', theme.building),
    road('minor-edge', classes('minor', 'service'), {
      'line-color': isBike ? '#8d9296' : theme.roadEdge,
      'line-width': width(1.2, 7),
    }),
    road('minor', classes('minor', 'service'), {
      'line-color': '#ffffff',
      'line-width': width(0.6, 5.5),
    }),
    ...ways(kind),
    road('major-edge', major, {
      'line-color': theme.roadEdge,
      'line-width': width(2.6, 12),
    }),
    road('major', major, {
      'line-color': isBike
        ? ex(
            'match',
            ['get', 'class'],
            ['primary', 'trunk', 'motorway'],
            '#d9dcde',
            '#ffffff',
          )
        : theme.major,
      'line-width': width(1.6, 9.5),
    }),
    road('rail', classes('rail'), {
      'line-color': '#777777',
      'line-width': 1.4,
      'line-dasharray': [4, 2],
    }),
    {
      id: 'contour-label',
      type: 'symbol',
      source: 'contours',
      'source-layer': 'contours',
      filter: where('>', ['get', 'level'], 0),
      layout: {
        'symbol-placement': 'line',
        'text-field': ex('to-string', ['get', 'ele']),
        'text-size': 9.5,
        'text-font': ['Noto Sans Regular'],
      },
      paint: {
        'text-color': theme.contour,
        'text-halo-color': '#ffffff',
        'text-halo-width': 1.2,
      },
    },
    label(
      'water-name',
      'water_name',
      undefined,
      ex(...name),
      12,
      '#2c6f94',
      'Italic',
    ),
    ...(isBike
      ? [
          label(
            'road-number',
            'transportation_name',
            where('has', 'ref'),
            ex('get', 'ref'),
            10.5,
            theme.ink,
            'Bold',
            { 'symbol-spacing': 200, 'symbol-placement': 'line' },
            { 'text-halo-width': 3, 'text-halo-color': '#ffe88a' },
          ),
          label(
            'cafe',
            'poi',
            kinds('cafe', 'bicycle', 'drinking_water', 'bakery'),
            ex(
              'concat',
              [
                'match',
                ['get', 'subclass'],
                'cafe',
                `${words.cafe} `,
                'bicycle',
                `${words.bikeShop} `,
                'bakery',
                `${words.bakery} `,
                `${words.water} `,
              ],
              ['coalesce', ['get', 'name'], ''],
            ),
            10.5,
            '#8a3d10',
            'Regular',
          ),
        ]
      : [
          label(
            'hut',
            'poi',
            kinds('alpine_hut', 'wilderness_hut'),
            ex('concat', '⌂ ', ['coalesce', ['get', 'name'], words.hut]),
            12,
            theme.huts,
            'Bold',
          ),
        ]),
    label(
      'peak',
      'mountain_peak',
      isBike ? where('<=', ['get', 'rank'], 2) : undefined,
      ex(
        'concat',
        '▲\n',
        ['coalesce', name, ''],
        [
          'case',
          ['has', 'ele'],
          ['concat', '\n', ['to-string', ['get', 'ele']]],
          '',
        ],
      ),
      isBike ? 10 : 12,
      theme.ink,
      isBike ? 'Regular' : 'Bold',
      { 'symbol-sort-key': ex('get', 'rank') },
    ),
    label(
      'place',
      'place',
      classes('city', 'town', 'village', 'hamlet'),
      ex(...name),
      ex('match', ['get', 'class'], ['city', 'town'], 16, 'village', 14, 11),
      theme.ink,
      'Bold',
    ),
  ];

  const hidden = new Set(
    Object.entries(OVERLAY_LAYERS).flatMap(([overlay, ids]) =>
      overlays.includes(overlay as AppMapOverlay) ? [] : ids,
    ),
  );
  const sources: Record<string, SourceSpecification> = {
    base: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    terrain: {
      type: 'raster-dem',
      tiles: [TERRAIN],
      tileSize: 512,
      encoding: 'terrarium',
      maxzoom: 13,
    },
    contours: { type: 'vector', maxzoom: 15, tiles: [contourTiles] },
    slope: {
      type: 'raster',
      tiles: [TERRAIN.replace('https', 'slope')],
      tileSize: 512,
      maxzoom: 13,
    },
    avalanche: {
      type: 'raster',
      // Empty until the bulletins are known
      tiles: [avalancheTiles(0)],
      tileSize: 512,
      minzoom: AVALANCHE_ZOOM,
      maxzoom: AVALANCHE_MAX_ZOOM,
    },
  };
  if (isWinter) {
    sources.ski = {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    };
  }
  if (kind === 'summer')
    sources.trails = {
      type: 'vector',
      url: 'https://tiles.openstreetmap.us/vector/trails.json',
    };
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources,
    layers: layers.map((layer) =>
      hidden.has(layer.id)
        ? ({
            ...layer,
            layout: { ...layer.layout, visibility: 'none' },
          } as LayerSpecification)
        : layer,
    ),
  };
}
