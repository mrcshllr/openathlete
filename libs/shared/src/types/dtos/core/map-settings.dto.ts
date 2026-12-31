import { z } from 'zod';

import { SPORT_TYPE } from '../../misc';

/**
 * The maps of the app under a track or a route. `official` is that of the
 * survey office where the track lies (Bavaria, Tyrol, Austria, Switzerland,
 * South Tyrol, France), else OpenTopoMap; `summer`, `winter` and `bike` are
 * drawn in the app itself.
 */
export const APP_MAPS = [
  'streets',
  'topo',
  'official',
  'summer',
  'winter',
  'bike',
] as const;
export type AppMap = (typeof APP_MAPS)[number];

/** What can be shown on a map or left out */
export const APP_MAP_OVERLAYS = [
  'contours',
  'huts',
  'trails',
  'nordic',
  'skiTours',
  'slope',
  'avalanche',
  'pistes',
  'lifts',
  'cycleRoutes',
  'mtbRoutes',
  'gradient',
  'unpaved',
  'cafes',
] as const;
export type AppMapOverlay = (typeof APP_MAP_OVERLAYS)[number];

/** The overlays each map has, in the order they are listed */
export const OVERLAYS_OF_MAP: Record<AppMap, readonly AppMapOverlay[]> = {
  streets: ['cycleRoutes', 'mtbRoutes', 'gradient'],
  topo: ['cycleRoutes', 'mtbRoutes', 'gradient'],
  official: ['cycleRoutes', 'mtbRoutes', 'gradient'],
  summer: ['trails', 'contours', 'huts', 'gradient', 'slope', 'avalanche'],
  winter: [
    'slope',
    'avalanche',
    'skiTours',
    'pistes',
    'lifts',
    'nordic',
    'contours',
    'huts',
  ],
  bike: [
    'cycleRoutes',
    'mtbRoutes',
    'gradient',
    'unpaved',
    'cafes',
    'contours',
    'slope',
    'avalanche',
  ],
};

/**
 * The overlays after another one was switched on or off. Of the two that
 * colour the slopes only one is shown: together neither can be read.
 */
export function toggleOverlay(
  overlays: readonly AppMapOverlay[],
  overlay: AppMapOverlay,
): AppMapOverlay[] {
  if (overlays.includes(overlay))
    return overlays.filter((other) => other !== overlay);
  const other =
    overlay === 'slope'
      ? 'avalanche'
      : overlay === 'avalanche'
        ? 'slope'
        : null;
  return [...overlays.filter((shown) => shown !== other), overlay];
}

/** The sports a map is chosen for; the others share `other` */
export const MAP_SPORTS = [
  'running',
  'trailRunning',
  'hiking',
  'roadBike',
  'gravelBike',
  'mountainBike',
  'skiTouring',
  'nordicSki',
  'alpineSki',
  'snowshoe',
  'other',
] as const;
export type MapSport = (typeof MAP_SPORTS)[number];

const SPORTS: Partial<Record<SPORT_TYPE, MapSport>> = {
  [SPORT_TYPE.RUNNING]: 'running',
  [SPORT_TYPE.WALK]: 'running',
  [SPORT_TYPE.TRAIL_RUNNING]: 'trailRunning',
  [SPORT_TYPE.HIKING]: 'hiking',
  [SPORT_TYPE.ROCK_CLIMBING]: 'hiking',
  [SPORT_TYPE.CYCLING]: 'roadBike',
  [SPORT_TYPE.E_BIKE_RIDE]: 'roadBike',
  [SPORT_TYPE.HANDCYCLE]: 'roadBike',
  [SPORT_TYPE.VELOMOBILE]: 'roadBike',
  [SPORT_TYPE.GRAVEL_RIDE]: 'gravelBike',
  [SPORT_TYPE.MOUNTAIN_BIKE_RIDE]: 'mountainBike',
  [SPORT_TYPE.E_MOUNTAIN_BIKE_RIDE]: 'mountainBike',
  [SPORT_TYPE.BACKCOUNTRY_SKI]: 'skiTouring',
  [SPORT_TYPE.NORDIC_SKI]: 'nordicSki',
  [SPORT_TYPE.ALPINE_SKI]: 'alpineSki',
  [SPORT_TYPE.SNOWBOARD]: 'alpineSki',
  [SPORT_TYPE.SNOWSHOE]: 'snowshoe',
};

export const mapSportOf = (sport: SPORT_TYPE | undefined): MapSport =>
  (sport && SPORTS[sport]) ?? 'other';

/** A type, not an interface: only that passes as Prisma's JSON */
export type MapChoice = {
  map: AppMap;
  overlays: AppMapOverlay[];
};

const SUGGESTED_MAPS: Record<MapSport, AppMap> = {
  running: 'summer',
  trailRunning: 'summer',
  hiking: 'summer',
  roadBike: 'bike',
  gravelBike: 'bike',
  mountainBike: 'bike',
  skiTouring: 'winter',
  nordicSki: 'winter',
  alpineSki: 'winter',
  snowshoe: 'winter',
  other: 'streets',
};

/** What a map shows for a sport until the athlete chooses */
export function suggestedOverlays(
  map: AppMap,
  sport: MapSport,
): AppMapOverlay[] {
  switch (map) {
    case 'summer':
      return sport === 'running' ? [] : ['trails', 'contours', 'huts'];
    case 'winter':
      switch (sport) {
        case 'nordicSki':
          return ['nordic', 'contours', 'huts'];
        case 'alpineSki':
          return ['pistes', 'lifts', 'huts'];
        case 'snowshoe':
          return ['slope', 'contours', 'huts'];
        default:
          return ['slope', 'skiTours', 'contours', 'huts'];
      }
    case 'bike':
      switch (sport) {
        case 'gravelBike':
          return ['cycleRoutes', 'gradient', 'unpaved', 'cafes', 'contours'];
        case 'mountainBike':
          return ['mtbRoutes', 'gradient', 'unpaved', 'contours'];
        default:
          return ['cycleRoutes', 'gradient', 'cafes'];
      }
    default:
      return [];
  }
}

export const suggestedMapChoice = (sport: MapSport): MapChoice => ({
  map: SUGGESTED_MAPS[sport],
  overlays: suggestedOverlays(SUGGESTED_MAPS[sport], sport),
});

/** The sports the athlete chose a map for: the others are on the suggestion */
export const mapSettingsSchema = z.record(
  z.enum(MAP_SPORTS),
  z.object({
    map: z.enum(APP_MAPS),
    overlays: z.array(z.enum(APP_MAP_OVERLAYS)).max(APP_MAP_OVERLAYS.length),
  }),
);

export type MapSettings = Partial<Record<MapSport, MapChoice>>;

/** The stored preference, whatever it holds */
export function readMapSettings(value: unknown): MapSettings {
  const parsed = mapSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

/** The athlete's standard for a sport */
export const mapChoiceFor = (
  settings: MapSettings,
  sport: MapSport,
): MapChoice => settings[sport] ?? suggestedMapChoice(sport);
