import { z } from 'zod';

import { MAX_CARBS_PER_HOUR } from '../../../utils/fueling';

/** A course longer than this is not one race */
export const MAX_COURSE_METRES = 500_000;
export const MAX_COURSE_WAYPOINTS = 60;
/** The pace fades by at most this from the first half to the second */
export const MAX_PLAN_FADE = 0.5;

export const raceWaypointSchema = z.object({
  name: z.string().trim().min(1).max(60),
  /** Metres from the start */
  distance: z.number().min(0).max(MAX_COURSE_METRES),
  /** Seconds spent there */
  stopSeconds: z.number().int().min(0).max(86_400).default(0),
  /** Seconds after the start by which one must have left */
  cutoffSeconds: z
    .number()
    .int()
    .min(0)
    .max(30 * 86_400)
    .nullable()
    .default(null),
});
export type RaceWaypointDto = z.infer<typeof raceWaypointSchema>;

export const updateRaceCourseDtoSchema = z.object({
  waypoints: z.array(raceWaypointSchema).max(MAX_COURSE_WAYPOINTS).optional(),
  /** Seconds from start to finish, stops included; null for an estimate */
  targetSeconds: z
    .number()
    .int()
    .min(60)
    .max(30 * 86_400)
    .nullable()
    .optional(),
  /** Second half slower than the first by this share; null for the athlete's own */
  fade: z.number().min(0).max(MAX_PLAN_FADE).nullable().optional(),
  /** Carbohydrate planned, in grams an hour of motion; null for none */
  carbsPerHour: z
    .number()
    .int()
    .min(0)
    .max(MAX_CARBS_PER_HOUR)
    .nullable()
    .optional(),
  /** Temperature expected at the start, in °C; null to leave heat out */
  temperature: z.number().min(-30).max(50).nullable().optional(),
});
export type UpdateRaceCourseDto = z.infer<typeof updateRaceCourseDtoSchema>;

const planLegSchema = z.object({
  /** The waypoint reached; empty for the finish */
  name: z.string(),
  distance: z.number(),
  climb: z.number(),
  descent: z.number(),
  movingSeconds: z.number(),
  /** Seconds after the start */
  arrival: z.number(),
  departure: z.number(),
  /** Seconds left on the cut-off when leaving; null without one */
  cutoffMargin: z.number().nullable(),
  /** Grams of carbohydrate to take on this leg; null when none is planned */
  carbs: z.number().nullable(),
});

export const raceCourseDtoSchema = z.object({
  /** Metres */
  distance: z.number(),
  climb: z.number(),
  descent: z.number(),
  /** One sample every 25 m: metres from the start, metres above sea level */
  profile: z.object({
    distance: z.array(z.number()),
    altitude: z.array(z.number()),
    /** Where each sample lies, as [latitude, longitude] */
    latlng: z.array(z.tuple([z.number(), z.number()])),
  }),
  waypoints: z.array(raceWaypointSchema),
  targetSeconds: z.number().nullable(),
  /** The fade set for this race, null when the athlete's own is used */
  fade: z.number().nullable(),
  /** Carbohydrate planned, in grams an hour of motion */
  carbsPerHour: z.number().nullable(),
  /** Temperature expected at the start, in °C */
  temperature: z.number().nullable(),
  /**
   * Seconds the heat and the altitude of the race add to an estimate, beyond
   * those of training; null on a target time, which they only spread, and
   * when neither is reckoned
   */
  conditionSeconds: z.number().nullable(),
  /** The athlete's own fade on long outings, null without enough of them */
  ownFade: z.number().nullable(),
  /** Slopes the athlete has run enough for their own speed to be used */
  ownSlopes: z.number(),
  /** The watch accounts of the athlete the course can be sent to */
  sendTo: z.array(z.enum(['suunto'])),
  /** Null when nothing can be reckoned: no target and no speed of the athlete */
  plan: z
    .object({
      legs: z.array(planLegSchema),
      movingSeconds: z.number(),
      totalSeconds: z.number(),
      basis: z.enum(['target', 'estimate']),
    })
    .nullable(),
});
export type RaceCourseDto = z.infer<typeof raceCourseDtoSchema>;

const reviewThirdSchema = z.object({
  /** Mean speed in motion, grade-adjusted when the recording has it, m/s */
  speed: z.number().nullable(),
  up: z.number().nullable(),
  flat: z.number().nullable(),
  down: z.number().nullable(),
});

export const raceReviewDtoSchema = z.object({
  /** The first, middle and last third of the time in motion */
  thirds: z.array(reviewThirdSchema).length(3),
  /** Change of speed from the first third to the last, in percent */
  fade: z.number().nullable(),
  /** Each waypoint against the plan; null without a plan of this route */
  legs: z
    .array(
      z.object({
        name: z.string(),
        distance: z.number(),
        /** Seconds after the start */
        planned: z.number(),
        actual: z.number(),
        delta: z.number(),
      }),
    )
    .nullable(),
});
export type RaceReviewDto = z.infer<typeof raceReviewDtoSchema>;
