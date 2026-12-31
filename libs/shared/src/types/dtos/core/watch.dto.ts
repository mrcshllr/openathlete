import { z } from 'zod';

/** The day asked for, in the watch's own calendar: YYYY-MM-DD */
export const watchTodayQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export type WatchTodayQuery = z.infer<typeof watchTodayQuerySchema>;

/**
 * A step a watch can follow, in the shape of Garmin's training API, whose
 * conversion it reuses: durations in seconds or meters, targets as absolute
 * ranges (bpm, watts, m/s for PACE and SPEED, rpm), or PERCENT of the
 * watch's own reference when the athlete has not set theirs.
 */
export const watchWorkoutStepSchema: z.ZodType<WatchWorkoutStep> = z.lazy(() =>
  z.union([
    z.object({
      type: z.literal('WorkoutStep'),
      stepOrder: z.number(),
      intensity: z.string(),
      description: z.string(),
      durationType: z.string(),
      durationValue: z.number().nullable(),
      targetType: z.string().nullable(),
      targetValueLow: z.number().nullable(),
      targetValueHigh: z.number().nullable(),
      targetValueType: z.string().nullable(),
    }),
    z.object({
      type: z.literal('WorkoutRepeatStep'),
      stepOrder: z.number(),
      repeatValue: z.number(),
      steps: z.array(watchWorkoutStepSchema),
    }),
  ]),
);

export type WatchWorkoutStep =
  | {
      type: 'WorkoutStep';
      stepOrder: number;
      intensity: string;
      description: string;
      durationType: string;
      durationValue: number | null;
      targetType: string | null;
      targetValueLow: number | null;
      targetValueHigh: number | null;
      targetValueType: string | null;
    }
  | {
      type: 'WorkoutRepeatStep';
      stepOrder: number;
      repeatValue: number;
      steps: WatchWorkoutStep[];
    };

export const watchSessionSchema = z.object({
  eventId: z.number(),
  /** The day it is planned for: YYYY-MM-DD */
  date: z.string(),
  name: z.string(),
  sport: z.string(),
  description: z.string(),
  goalDuration: z.number().nullable(),
  goalDistance: z.number().nullable(),
  /** Meters to climb */
  goalAscent: z.number().nullable(),
  steps: z.array(watchWorkoutStepSchema),
});

export type WatchSession = z.infer<typeof watchSessionSchema>;

export const watchZoneSchema = z.object({
  name: z.string(),
  min: z.number(),
  max: z.number(),
  /** The sports the values are for; empty for every sport */
  sports: z.array(z.string()),
});

export const watchTodayResponseSchema = z.object({
  sessions: z.array(watchSessionSchema),
  /**
   * The week after, to look ahead, and for a watch without network on the
   * days that follow
   */
  upcoming: z.array(watchSessionSchema),
  /** The athlete's latest reference values, by metric type */
  metrics: z.record(z.string(), z.number()),
  /** Heart rate in bpm, power in watts, pace in min/km */
  zones: z.object({
    HEARTRATE: z.array(watchZoneSchema),
    POWER: z.array(watchZoneSchema),
    PACE: z.array(watchZoneSchema),
  }),
  /** The best average power over some durations, for each sport with any */
  powerRecords: z.array(
    z.object({ sport: z.string(), seconds: z.number(), watts: z.number() }),
  ),
});

export type WatchTodayResponse = z.infer<typeof watchTodayResponseSchema>;
