import { z } from 'zod';

import { ROUTE_MAP_WIDTHS } from '../../../utils/route-map';
import { MAX_COURSE_METRES, MAX_COURSE_WAYPOINTS } from './race-course.dto';

/** Routes an athlete can keep */
export const MAX_ROUTES = 200;

export const routeWaypointSchema = z.object({
  name: z.string().trim().min(1).max(60),
  /** Metres from the start */
  distance: z.number().min(0).max(MAX_COURSE_METRES),
  /** Whether the watch starts a new lap there */
  lap: z.boolean().default(true),
});
export type RouteWaypointDto = z.infer<typeof routeWaypointSchema>;

export const updateRouteDtoSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  /** Replace the whole list */
  waypoints: z.array(routeWaypointSchema).max(MAX_COURSE_WAYPOINTS).optional(),
});
export type UpdateRouteDto = z.infer<typeof updateRouteDtoSchema>;

/** How the way between two points of a planned route is chosen */
export const routePlanProfileSchema = z.enum(['HIKING', 'MTB', 'BIKE', 'ROAD']);
export type RoutePlanProfile = z.infer<typeof routePlanProfileSchema>;

/** Points an athlete can set in one plan */
export const MAX_ROUTE_PLAN_POINTS = 100;
/** Points of the line between them, about 400 km of mountain path */
export const MAX_ROUTE_LINE_POINTS = 30_000;
/** Metres as the crow flies between two points: beyond it takes too long */
export const MAX_ROUTE_LEG_METRES = 100_000;

const latitudeSchema = z.number().min(-90).max(90);
const longitudeSchema = z.number().min(-180).max(180);
/** [latitude, longitude] */
const positionSchema = z.tuple([latitudeSchema, longitudeSchema]);
/** [latitude, longitude, altitude where it is known] */
const linePointSchema = z.tuple([
  latitudeSchema,
  longitudeSchema,
  z.number().min(-500).max(9000).nullable(),
]);

export const routeLegQuerySchema = z.object({
  profile: routePlanProfileSchema,
  from: positionSchema,
  to: positionSchema,
  /** As the crow flies instead of along paths */
  straight: z.boolean().default(false),
});
export type RouteLegQuery = z.infer<typeof routeLegQuerySchema>;

export const routeLegDtoSchema = z.object({
  line: z.array(linePointSchema).min(1),
});
export type RouteLegDto = z.infer<typeof routeLegDtoSchema>;

/** Whether this server can plan routes */
export const routePlannerDtoSchema = z.object({ available: z.boolean() });
export type RoutePlannerDto = z.infer<typeof routePlannerDtoSchema>;

export const savePlannedRouteDtoSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    profile: routePlanProfileSchema,
    /** The points set by hand */
    points: z
      .array(
        z.object({
          latlng: positionSchema,
          /** Whether the way to it was drawn straight */
          straight: z.boolean().default(false),
          /** Where it lies in `line` */
          index: z.number().int().min(0),
          /** Makes it a waypoint of the route */
          waypoint: routeWaypointSchema
            .pick({ name: true, lap: true })
            .nullable()
            .default(null),
        }),
      )
      .min(2)
      .max(MAX_ROUTE_PLAN_POINTS),
    line: z.array(linePointSchema).min(2).max(MAX_ROUTE_LINE_POINTS),
  })
  .refine(
    ({ points, line }) =>
      points[0].index === 0 &&
      points[points.length - 1].index === line.length - 1 &&
      points.every(({ index }, i) => i === 0 || index >= points[i - 1].index),
    { message: 'The points must follow the line', path: ['points'] },
  );
export type SavePlannedRouteDto = z.infer<typeof savePlannedRouteDtoSchema>;

/** What a planned route was drawn with, to go on drawing it */
export const routePlanSchema = z.object({
  profile: routePlanProfileSchema,
  points: z.array(
    z.object({
      latlng: positionSchema,
      straight: z.boolean(),
      /** Metres from the start: a waypoint there belongs to this point */
      distance: z.number(),
    }),
  ),
});
export type RoutePlanDto = z.infer<typeof routePlanSchema>;

export const routeMapDetailSchema = z.enum(['normal', 'fine']);

export const buildRouteMapDtoSchema = z.object({
  /** Metres covered on each side of the route */
  width: z
    .number()
    .int()
    .refine((width) => (ROUTE_MAP_WIDTHS as readonly number[]).includes(width)),
  detail: routeMapDetailSchema,
});
export type BuildRouteMapDto = z.infer<typeof buildRouteMapDtoSchema>;

export const routeMapDtoSchema = z.object({
  width: z.number(),
  detail: routeMapDetailSchema,
  status: z.enum(['BUILDING', 'READY', 'FAILED']),
  /**
   * Why it failed: the route lies outside the countries with a map, or
   * their servers did not answer
   */
  failure: z.enum(['OUTSIDE', 'SOURCE']).nullable(),
  /** Tiles looked at so far, and in all */
  done: z.number(),
  total: z.number(),
  /** Tiles that hold a map, once ready: fewer than `total` across a border */
  tiles: z.number(),
  bytes: z.number(),
  /** Changes with each build: a watch holding another one has an old map */
  version: z.string(),
  /** To be shown on the map, as the sources ask */
  attribution: z.string(),
});
export type RouteMapDto = z.infer<typeof routeMapDtoSchema>;

export const routeSummaryDtoSchema = z.object({
  routeId: z.number(),
  name: z.string(),
  /** Metres */
  distance: z.number(),
  climb: z.number(),
  descent: z.number(),
  waypoints: z.array(routeWaypointSchema),
  /** Changes with the route's name, waypoints and line */
  updatedAt: z.string(),
  map: routeMapDtoSchema.nullable(),
});
export type RouteSummaryDto = z.infer<typeof routeSummaryDtoSchema>;

export const routeDtoSchema = routeSummaryDtoSchema.extend({
  /** Null for a route that was imported */
  plan: routePlanSchema.nullable(),
  /** One sample every 25 m */
  profile: z.object({
    distance: z.array(z.number()),
    altitude: z.array(z.number()),
    /** Where each sample lies, as [latitude, longitude] */
    latlng: z.array(z.tuple([z.number(), z.number()])),
  }),
});
export type RouteDto = z.infer<typeof routeDtoSchema>;

/** How steep the ground is along a route */
export const routeTerrainDtoSchema = z.object({
  /**
   * Degrees of the steepest place within ROUTE_TERRAIN_REACH of each sample of
   * the profile; null without height data
   */
  steepness: z.array(z.number().nullable()),
});
export type RouteTerrainDto = z.infer<typeof routeTerrainDtoSchema>;

/** A route as a watch follows it: running sums at each sample */
export const watchRouteDtoSchema = routeDtoSchema.extend({
  track: z.object({
    /** Metres climbed and descended up to each sample */
    ascent: z.array(z.number()),
    descent: z.array(z.number()),
    /**
     * Seconds in motion up to each sample at the athlete's own running speed
     * on each slope (the model's shape without enough runs): the watch
     * scales them to the day
     */
    seconds: z.array(z.number()),
  }),
});
export type WatchRouteDto = z.infer<typeof watchRouteDtoSchema>;
