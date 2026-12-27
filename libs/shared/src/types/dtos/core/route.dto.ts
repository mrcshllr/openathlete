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
  /** Changes with the route's name and waypoints */
  updatedAt: z.string(),
  map: routeMapDtoSchema.nullable(),
});
export type RouteSummaryDto = z.infer<typeof routeSummaryDtoSchema>;

export const routeDtoSchema = routeSummaryDtoSchema.extend({
  /** One sample every 25 m */
  profile: z.object({
    distance: z.array(z.number()),
    altitude: z.array(z.number()),
    /** Where each sample lies, as [latitude, longitude] */
    latlng: z.array(z.tuple([z.number(), z.number()])),
  }),
});
export type RouteDto = z.infer<typeof routeDtoSchema>;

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
