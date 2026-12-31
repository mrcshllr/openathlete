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
  'weather',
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
  lapHeartRateBars: ['graphic', 'lap', 'heartRate'],
  paceTarget: ['graphic', 'pace', 'speed'],
  kilometerBars: ['graphic', 'pace', 'speed'],
  climbRateBars: ['graphic', 'altitude', 'speed'],
  routeProgress: ['graphic', 'route', 'altitude'],
  routeWaypoints: ['graphic', 'route', 'distance'],
  bestPower: ['graphic', 'power'],
  cadenceTarget: ['graphic', 'form'],
  lapRace: ['graphic', 'lap', 'distance'],
  goalRings: ['graphic', 'session'],
  paceHeartRate: ['graphic', 'heartRate', 'pace'],
  temperature: ['weather'],
  feelsLike: ['weather'],
  gusts: ['weather'],
  precipitationStart: ['weather'],
  precipitationBars: ['graphic', 'weather'],
  weatherProfile: ['graphic', 'weather', 'route'],
  windCompass: ['graphic', 'weather'],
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
export const WATCH_MAP_SEASONS = ['summer', 'winter', 'bike'] as const;
export type WatchMapSeason = (typeof WATCH_MAP_SEASONS)[number];

/** What each look of the vector map can leave out */
export const WATCH_MAP_LAYERS = {
  summer: ['contours', 'hikingRoutes', 'pois'],
  winter: ['contours', 'skiTours', 'pistes', 'nordic', 'pois'],
  bike: ['contours', 'cycleRoutes', 'mtbRoutes', 'pois'],
} as const satisfies Record<WatchMapSeason, readonly string[]>;
export type WatchMapLayer = (typeof WATCH_MAP_LAYERS)[WatchMapSeason][number];

/** Any name passes: a watch newer than the server may know fields it does not */
const watchFieldNameSchema = z.string().regex(/^[A-Za-z0-9]{1,40}$/);

/** How high a row of a page is; the weights are PageRow.swift's */
export const WATCH_ROW_HEIGHTS = ['S', 'M', 'L'] as const;
export type WatchRowHeight = (typeof WATCH_ROW_HEIGHTS)[number];
export const WATCH_ROW_WEIGHTS: Record<WatchRowHeight, number> = {
  S: 1,
  M: 1.6,
  L: 2.6,
};
export const WATCH_MAX_ROW_FIELDS = 3;

export const watchPageRowSchema = z.object({
  /** How many fields share it */
  count: z.number().int().min(1).max(WATCH_MAX_ROW_FIELDS),
  height: z.enum(WATCH_ROW_HEIGHTS),
});

export type WatchPageRow = z.infer<typeof watchPageRowSchema>;

/** Minutes a trend can cover; 0 is the whole recording */
export const WATCH_TREND_MINUTES = [1, 5, 15, 60, 0] as const;
export const WATCH_FIELD_COLOURS = ['white', 'quantity', 'zone'] as const;
export type WatchFieldColour = (typeof WATCH_FIELD_COLOURS)[number];
export const WATCH_TREND_VALUES = ['lap', 'average'] as const;
export type WatchTrendValue = (typeof WATCH_TREND_VALUES)[number];
export const WATCH_TREND_LINES = ['average', 'target'] as const;
export type WatchTrendLine = (typeof WATCH_TREND_LINES)[number];

/**
 * How one field is drawn, where that differs from the usual. Any name passes,
 * as with the fields.
 */
export const watchFieldStyleSchema = z.object({
  /** `graph`: the picture leads, the figure goes into its header */
  display: watchFieldNameSchema.optional(),
  /** WATCH_TREND_MINUTES */
  minutes: z.number().int().min(0).max(240).optional(),
  /** WATCH_FIELD_COLOURS; left out, as `colouredValues` */
  colour: watchFieldNameSchema.optional(),
  /** WATCH_TREND_LINES, across a trend */
  line: watchFieldNameSchema.optional(),
  /** WATCH_TREND_VALUES: the figure over a trend; left out, the current one */
  value: watchFieldNameSchema.optional(),
});

export type WatchFieldStyle = z.infer<typeof watchFieldStyleSchema>;

export const watchPageSchema = z.object({
  /** As many as the page shows, in reading order */
  fields: z.array(watchFieldNameSchema).min(1).max(WATCH_MAX_FIELDS),
  /**
   * How the fields share the page. Left out, or for another number of fields:
   * the number's usual arrangement (usualWatchPageRows).
   */
  rows: z.array(watchPageRowSchema).min(1).max(WATCH_MAX_FIELDS).optional(),
  /** One for each field; null, or left out, is the usual look */
  styles: z
    .array(watchFieldStyleSchema.nullable())
    .max(WATCH_MAX_FIELDS)
    .optional(),
});

export type WatchPage = z.infer<typeof watchPageSchema>;

const watchPagesSchema = z.array(watchPageSchema).min(1).max(WATCH_MAX_PAGES);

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
  /**
   * The page with the weather, and its line under the controls. Left out, like
   * the next one, by a watch app older than them.
   */
  weatherPage: z.boolean().optional(),
  /** Vibrate before rain, snow, strong gusts and thunderstorms */
  weatherAlerts: z.boolean().optional(),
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
  /**
   * What the vector map leaves out (WATCH_MAP_LAYERS), any name as with the
   * fields. Left out by a watch app older than it.
   */
  mapHiddenLayers: z.array(watchFieldNameSchema).max(20).optional(),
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
  /**
   * Steps or turns a minute the cadence's band aims at. Left out: the sport's
   * usual range (defaultWatchCadence).
   */
  cadenceLow: z.number().min(20).max(260).optional(),
  cadenceHigh: z.number().min(20).max(260).optional(),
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
    weatherPage: true,
    weatherAlerts: true,
    showMap: true,
    mapHeadingUp: false,
    mapOverlay: 'none',
    mapSeason: kind === 'bike' ? 'bike' : kind === 'ski' ? 'winter' : 'summer',
    mapHiddenLayers: [],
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

/** The range of the cadence's band for a sport nobody set one for */
export function defaultWatchCadence(sport: WatchSport): {
  low: number;
  high: number;
} {
  const ranges: Record<SportKind, { low: number; high: number }> = {
    run: { low: 170, high: 180 },
    bike: { low: 85, high: 95 },
    ski: { low: 50, high: 60 },
    walk: { low: 105, high: 120 },
  };
  return ranges[SPORT_KINDS[sport]];
}

/** The page's own rows, unless they are for another number of fields */
export function ownWatchPageRows(page: WatchPage): WatchPageRow[] | undefined {
  const count = page.rows?.reduce((sum, row) => sum + row.count, 0);
  return count === page.fields.length ? page.rows : undefined;
}

/** Which fields share a row of the page, as the watch lays them out */
export function watchPageRows(page: WatchPage): number[][] {
  const { fields } = page;
  const own = ownWatchPageRows(page);
  if (own) {
    let next = 0;
    return own.map((row) => Array.from({ length: row.count }, () => next++));
  }
  const count = fields.length;
  if (count === 3 && isGraphicWatchField(fields[2])) return [[0, 1], [2]];
  if (count <= 3) return fields.map((_, index) => [index]);
  const rows: number[][] = [];
  for (let index = 0; index < count; index += 2) {
    rows.push(index + 1 < count ? [index, index + 1] : [index]);
  }
  return rows;
}

/**
 * The page's rows to start editing from: its own, or its usual arrangement
 * with the heights that come closest to it
 */
export function editableWatchPageRows(page: WatchPage): WatchPageRow[] {
  const own = ownWatchPageRows(page);
  if (own) return own;
  const rows = watchPageRows(page);
  return rows.map((slots) => {
    const single = slots.length === 1 && rows[0].length > 1;
    const graphic =
      slots.length === 1 && isGraphicWatchField(page.fields[slots[0]]);
    return {
      count: slots.length,
      height:
        graphic && rows.length === 2 ? 'L' : graphic || single ? 'M' : 'S',
    };
  });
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
