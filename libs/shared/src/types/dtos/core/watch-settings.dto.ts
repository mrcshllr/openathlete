import { z } from 'zod';

/**
 * How the Apple Watch app (apps/watch) records each sport: its data pages,
 * laps and alarms. The names are the raw values of the watch's own enums
 * (Sport.swift, DataField.swift), and the defaults those of
 * SportSettings.swift; a test of the web app compares both sides.
 */
export const WATCH_SPORTS = [
  'running',
  'trailRunning',
  'skiTouring',
  'nordicClassic',
  'nordicSkating',
  'roadBike',
  'gravelBike',
  'mountainBike',
  'hiking',
  'mountaineering',
] as const;

export const watchSportSchema = z.enum(WATCH_SPORTS);
export type WatchSport = z.infer<typeof watchSportSchema>;

/** The groups of the field picker, in its order */
export const WATCH_FIELD_CATEGORIES = [
  'graphic',
  'time',
  'distance',
  'pace',
  'speed',
  'altitude',
  'heartRate',
  'power',
  'form',
  'lap',
  'session',
  'route',
  'other',
] as const;

export type WatchFieldCategory = (typeof WATCH_FIELD_CATEGORIES)[number];

/** Every field, with the groups it is listed in */
export const WATCH_FIELDS = {
  time: ['time'],
  elapsedTime: ['time'],
  clock: ['time', 'other'],
  distance: ['distance'],
  pace: ['pace'],
  averagePace: ['pace'],
  speed: ['speed'],
  averageSpeed: ['speed'],
  maxSpeed: ['speed'],
  gradeAdjustedPace: ['pace'],
  normalizedGradedPace: ['pace'],
  heartRate: ['heartRate'],
  averageHeartRate: ['heartRate'],
  maxHeartRate: ['heartRate'],
  heartRateZone: ['heartRate'],
  heartRatePercentMax: ['heartRate'],
  power: ['power'],
  power3s: ['power'],
  averagePower: ['power'],
  normalizedPower: ['power'],
  maxPower: ['power'],
  powerZone: ['power'],
  cadence: ['form'],
  averageCadence: ['form'],
  strideLength: ['form'],
  groundContactTime: ['form'],
  verticalOscillation: ['form'],
  altitude: ['altitude'],
  ascent: ['altitude'],
  descent: ['altitude'],
  grade: ['altitude'],
  verticalSpeed: ['altitude', 'speed'],
  averageAscentSpeed: ['altitude', 'speed'],
  calories: ['other'],
  lapNumber: ['lap'],
  lapTime: ['lap', 'time'],
  lapDistance: ['lap', 'distance'],
  lapPace: ['lap', 'pace'],
  lapSpeed: ['lap', 'speed'],
  lapHeartRate: ['lap', 'heartRate'],
  lapPower: ['lap', 'power'],
  lapNormalizedGradedPace: ['lap', 'pace'],
  lapAscent: ['lap', 'altitude'],
  lapAscentSpeed: ['lap', 'altitude', 'speed'],
  lastLapTime: ['lap', 'time'],
  lastLapPace: ['lap', 'pace'],
  lastLapSpeed: ['lap', 'speed'],
  stepRemaining: ['session', 'time', 'distance'],
  stepTarget: ['session'],
  normalizedGradedPaceRolling: ['pace'],
  lastLapNormalizedGradedPace: ['lap', 'pace'],
  heartRateZoneArc: ['graphic', 'heartRate'],
  powerZoneArc: ['graphic', 'power'],
  heartRateTrend: ['graphic', 'heartRate'],
  paceTrend: ['graphic', 'pace', 'speed'],
  gradedPaceTrend: ['graphic', 'pace'],
  powerTrend: ['graphic', 'power'],
  paceAgainstAverage: ['graphic', 'pace', 'speed'],
  timeInZones: ['graphic', 'heartRate'],
  altitudeProfile: ['graphic', 'altitude'],
  lapBars: ['graphic', 'lap'],
  lapProgress: ['graphic', 'lap'],
  gradeSlope: ['graphic', 'altitude'],
  cadenceBand: ['graphic', 'form'],
  stepValue: ['session'],
  stepAverage: ['session'],
  stepNumber: ['session'],
  waypointDistance: ['route', 'distance'],
  waypointAscent: ['route', 'altitude'],
  waypointDescent: ['route', 'altitude'],
  waypointTime: ['route', 'time'],
  waypointArrival: ['route', 'time'],
  endDistance: ['route', 'distance'],
  endAscent: ['route', 'altitude'],
  endDescent: ['route', 'altitude'],
  endTime: ['route', 'time'],
  endArrival: ['route', 'time'],
  climbDistance: ['route', 'distance'],
  climbAscent: ['route', 'altitude'],
  climbGrade: ['route', 'altitude'],
  climbTime: ['route', 'time'],
  slopeHere: ['altitude'],
  slopeAround: ['altitude'],
} as const satisfies Record<string, readonly WatchFieldCategory[]>;

export type WatchField = keyof typeof WATCH_FIELDS;

export const isWatchField = (field: string): field is WatchField =>
  Object.hasOwn(WATCH_FIELDS, field);

export const isGraphicWatchField = (field: string): boolean =>
  isWatchField(field) &&
  (WATCH_FIELDS[field] as readonly WatchFieldCategory[]).includes('graphic');

export const WATCH_MAX_PAGES = 5;
export const WATCH_MAX_FIELDS = 8;
/** Values under the map, which keeps its size: more of them are smaller */
export const WATCH_MAX_MAP_FIELDS = 6;
export const WATCH_DEFAULT_MAP_FIELDS: readonly WatchField[] = [
  'distance',
  'ascent',
];
/** Values under the target on the page of a planned session's step */
export const WATCH_MAX_INTERVAL_FIELDS = 6;
export const WATCH_DEFAULT_INTERVAL_FIELDS: readonly WatchField[] = [
  'stepRemaining',
  'stepValue',
  'heartRate',
  'stepAverage',
];
/** Minutes the rolling NGP can average over */
export const WATCH_NGP_WINDOWS = [3, 5, 10] as const;
/** Meters of the automatic lap; null is off */
export const WATCH_AUTO_LAPS = [
  null,
  200,
  400,
  500,
  1000,
  2000,
  5000,
  10000,
] as const;

/** Meters around a waypoint within which it counts as reached */
export const WATCH_WAYPOINT_RADII = [10, 25, 50, 100] as const;
/** What the route's line alone gives, and what a watch app without the setting does */
export const WATCH_DEFAULT_WAYPOINT_RADIUS = 10;

/** What can lie over the watch's vector map */
export const WATCH_MAP_OVERLAYS = ['none', 'slope', 'avalanche'] as const;
export type WatchMapOverlay = (typeof WATCH_MAP_OVERLAYS)[number];

/** How the watch's vector map looks */
export const WATCH_MAP_SEASONS = ['summer', 'winter'] as const;
export type WatchMapSeason = (typeof WATCH_MAP_SEASONS)[number];

/** Any name passes: a watch newer than the server may know fields it does not */
const watchFieldNameSchema = z.string().regex(/^[A-Za-z0-9]{1,40}$/);

const watchPagesSchema = z
  .array(
    z.object({
      /** As many as the page shows, in reading order */
      fields: z.array(watchFieldNameSchema).min(1).max(WATCH_MAX_FIELDS),
    }),
  )
  .min(1)
  .max(WATCH_MAX_PAGES);

export const watchSportSettingsSchema = z.object({
  pages: watchPagesSchema,
  autoLapMeters: z.number().min(50).max(100_000).nullable(),
  /**
   * On a route, a lap at each of its waypoints in place of the automatic one.
   * Left out, like the next one, by a watch app older than routes.
   */
  waypointLaps: z.boolean().optional(),
  /** Vibrate when leaving the route, and back on it */
  offRouteAlerts: z.boolean().optional(),
  /**
   * Meters around a waypoint within which it counts as reached, for its lap
   * and its notice. Left out by a watch app older than the setting.
   */
  waypointRadius: z.number().min(10).max(500).optional(),
  /**
   * On a route, the pages with its height profile and with its climbs. Left
   * out, like the next one, by a watch app older than them.
   */
  routeProfile: z.boolean().optional(),
  /** Vibrate at the foot and at the top of a route's climbs */
  climbAlerts: z.boolean().optional(),
  /** Vibrate before a route passes ground of 35 degrees and more */
  steepAlerts: z.boolean().optional(),
  showMap: z.boolean(),
  /**
   * The map turns with the athlete, else north stays up. Left out by a watch
   * app older than it.
   */
  mapHeadingUp: z.boolean().optional(),
  /**
   * What lies over the vector map (WATCH_MAP_OVERLAYS), any name as with the
   * fields. Left out by a watch app older than it.
   */
  mapOverlay: watchFieldNameSchema.optional(),
  /** The look of the vector map (WATCH_MAP_SEASONS), as the overlay */
  mapSeason: watchFieldNameSchema.optional(),
  /** The values under the map; left out by a watch app older than them */
  mapFields: z
    .array(watchFieldNameSchema)
    .min(1)
    .max(WATCH_MAX_MAP_FIELDS)
    .optional(),
  /** The values of the interval page; left out by a watch app older than them */
  intervalFields: z
    .array(watchFieldNameSchema)
    .min(1)
    .max(WATCH_MAX_INTERVAL_FIELDS)
    .optional(),
  /** Vibrate at each step of a planned session and when off its target */
  intervalAlerts: z.boolean(),
  ngpWindow: z.number().int().min(1).max(60),
  colouredValues: z.boolean(),
  /** Vibrations outside planned sessions */
  alarms: z.object({
    heartRateEnabled: z.boolean(),
    heartRateLow: z.number().min(30).max(250),
    heartRateHigh: z.number().min(30).max(250),
    paceEnabled: z.boolean(),
    /** Seconds per kilometer: slower than this vibrates */
    paceSlowest: z.number().min(60).max(3600),
    /** Seconds per kilometer: faster than this vibrates */
    paceFastest: z.number().min(60).max(3600),
  }),
});

export type WatchSportSettings = z.infer<typeof watchSportSettingsSchema>;

export const saveWatchSportSettingsSchema = z.object({
  settings: watchSportSettingsSchema,
  /**
   * When they were changed on the watch, which may upload them hours later.
   * Left out: now.
   */
  changedAt: z.string().datetime({ offset: true }).optional(),
});

export type SaveWatchSportSettingsDto = z.infer<
  typeof saveWatchSportSettingsSchema
>;

export const watchSportSettingsEntrySchema = z.object({
  sport: watchSportSchema,
  settings: watchSportSettingsSchema,
  changedAt: z.string(),
});

export type WatchSportSettingsEntry = z.infer<
  typeof watchSportSettingsEntrySchema
>;

/** The sports set up so far: the others are on their defaults */
export const watchSettingsResponseSchema = z.object({
  sports: z.array(watchSportSettingsEntrySchema),
});

export type WatchSettingsResponse = z.infer<typeof watchSettingsResponseSchema>;

export const WATCH_MAX_PRESETS = 30;

/** Data pages saved under a name, for any sport: one page, or a whole set */
export const saveWatchPresetSchema = z.object({
  name: z.string().trim().min(1).max(40),
  pages: watchPagesSchema,
});

export type SaveWatchPresetDto = z.infer<typeof saveWatchPresetSchema>;

export const renameWatchPresetSchema = saveWatchPresetSchema.pick({
  name: true,
});

export type RenameWatchPresetDto = z.infer<typeof renameWatchPresetSchema>;

export const watchPresetSchema = saveWatchPresetSchema.extend({
  watchPresetId: z.number().int(),
});

export type WatchPreset = z.infer<typeof watchPresetSchema>;

export const watchPresetsResponseSchema = z.object({
  presets: z.array(watchPresetSchema),
});

export type WatchPresetsResponse = z.infer<typeof watchPresetsResponseSchema>;

type SportKind = 'run' | 'bike' | 'ski' | 'walk';

const SPORT_KINDS: Record<WatchSport, SportKind> = {
  running: 'run',
  trailRunning: 'run',
  skiTouring: 'ski',
  nordicClassic: 'ski',
  nordicSkating: 'ski',
  roadBike: 'bike',
  gravelBike: 'bike',
  mountainBike: 'bike',
  hiking: 'walk',
  mountaineering: 'walk',
};

const DEFAULT_PAGES: Record<SportKind, WatchField[][]> = {
  run: [
    ['heartRate', 'pace', 'distance', 'time', 'lapPace', 'averagePace'],
    [
      'gradeAdjustedPace',
      'normalizedGradedPaceRolling',
      'normalizedGradedPace',
      'power',
      'cadence',
      'lapNormalizedGradedPace',
    ],
    [
      'altitude',
      'ascent',
      'verticalSpeed',
      'grade',
      'descent',
      'averageAscentSpeed',
    ],
    [
      'lapNumber',
      'lapTime',
      'lapDistance',
      'lapPace',
      'lapHeartRate',
      'lapPower',
      'lastLapTime',
      'lastLapPace',
    ],
  ],
  bike: [
    ['speed', 'heartRate', 'distance', 'time', 'averageSpeed', 'ascent'],
    ['power3s', 'normalizedPower', 'averagePower', 'cadence'],
    ['altitude', 'grade', 'verticalSpeed', 'ascent'],
    ['lapNumber', 'lapTime', 'lapDistance', 'lapSpeed'],
  ],
  ski: [
    ['heartRate', 'speed', 'distance', 'time', 'ascent', 'descent'],
    ['altitude', 'verticalSpeed', 'averageAscentSpeed', 'grade'],
    ['lapNumber', 'lapTime', 'lapAscent', 'lapAscentSpeed'],
  ],
  walk: [
    ['time', 'distance', 'heartRate', 'ascent', 'altitude', 'averagePace'],
    ['verticalSpeed', 'averageAscentSpeed', 'grade', 'descent'],
    ['clock', 'calories', 'elapsedTime'],
  ],
};

/** What the watch shows for a sport nobody has set up */
export function defaultWatchSportSettings(
  sport: WatchSport,
): WatchSportSettings {
  const kind = SPORT_KINDS[sport];
  return {
    pages: DEFAULT_PAGES[kind].map((fields) => ({ fields: [...fields] })),
    autoLapMeters: kind === 'bike' ? 5000 : sport === 'running' ? 1000 : null,
    waypointLaps: true,
    offRouteAlerts: true,
    waypointRadius: WATCH_DEFAULT_WAYPOINT_RADIUS,
    routeProfile: true,
    climbAlerts: true,
    steepAlerts: false,
    showMap: true,
    mapHeadingUp: false,
    mapOverlay: 'none',
    mapSeason: 'summer',
    mapFields: [...WATCH_DEFAULT_MAP_FIELDS],
    intervalFields: [...WATCH_DEFAULT_INTERVAL_FIELDS],
    intervalAlerts: true,
    ngpWindow: 5,
    colouredValues: false,
    alarms: {
      heartRateEnabled: false,
      heartRateLow: 110,
      heartRateHigh: 165,
      paceEnabled: false,
      paceSlowest: 360,
      paceFastest: 270,
    },
  };
}

/** Which fields share a row of the page, as the watch lays them out */
export function watchPageRows(fields: string[]): number[][] {
  const count = fields.length;
  if (count === 3 && isGraphicWatchField(fields[2])) return [[0, 1], [2]];
  if (count <= 3) return fields.map((_, index) => [index]);
  const rows: number[][] = [];
  for (let index = 0; index < count; index += 2) {
    rows.push(index + 1 < count ? [index, index + 1] : [index]);
  }
  return rows;
}

/** Which values under the map, or of the interval page, share a row: one row or two, never more */
export function watchMapRows(fields: string[]): number[][] {
  const count = fields.length;
  const first = count > 4 ? 3 : 2;
  const slots = fields.map((_, index) => index);
  return count > first ? [slots.slice(0, first), slots.slice(first)] : [slots];
}

/** The page with that many fields: the last ones go, or the time fills up */
export function resizeWatchPage(fields: string[], count: number): string[] {
  return Array.from({ length: count }, (_, index) => fields[index] ?? 'time');
}
