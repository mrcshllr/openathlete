import { z } from 'zod';

import { mapBoundsSchema } from './map-area.dto';

/** The bulletins kept for each region, to read up on the days before */
export const AVALANCHE_BULLETIN_DAYS = 5;

export const avalancheBulletinQuerySchema = z.object({
  /** Most services write in both; some of the neighbours only come in English */
  lang: z.enum(['de', 'en']).default('de'),
  /** west,south,east,north: a map on the watch the server does not know */
  bbox: z
    .string()
    .transform((value) => value.split(',').map(Number))
    .pipe(mapBoundsSchema)
    .optional(),
  /** `false`: only for the bbox, as a map in the app needs it */
  areas: z.enum(['true', 'false']).default('true'),
});
export type AvalancheBulletinQuery = z.infer<
  typeof avalancheBulletinQuerySchema
>;
export type AvalancheBulletinQueryInput = z.input<
  typeof avalancheBulletinQuerySchema
>;

/**
 * Between which heights something holds, as the bulletin says it: metres, or
 * `treeline`; null for no limit
 */
const elevationSchema = z.object({
  lower: z.string().nullable(),
  upper: z.string().nullable(),
});

/** Of the day it holds for: `all_day`, `earlier` or `later` */
const periodSchema = z.string();

export const avalancheBulletinSchema = z.object({
  id: z.string(),
  /** Those of the warning regions asked for that it holds for */
  regionIds: z.array(z.string()),
  publishedAt: z.string(),
  validFrom: z.string(),
  /** After it, the bulletin is history */
  validTo: z.string(),
  /** Who wrote it, to be named with it */
  source: z.object({
    name: z.string(),
    website: z.string(),
    /** Null where the service names no licence: for the athlete's own use */
    license: z.string().nullable(),
  }),
  dangerRatings: z.array(
    elevationSchema.extend({
      /** 1 to 5; 0 without a rating */
      level: z.number().int().min(0).max(5),
      period: periodSchema,
    }),
  ),
  problems: z.array(
    elevationSchema.extend({
      /** As in CAAML: `wind_slab`, `persistent_weak_layers` … */
      kind: z.string(),
      /** N, NE, E … */
      aspects: z.array(z.string()),
      period: periodSchema,
    }),
  ),
  /** The service's own words, unchanged but for the markup; empty without */
  highlights: z.string(),
  activity: z.string(),
  snowpack: z.string(),
  tendency: z.string(),
});
export type AvalancheBulletinDto = z.infer<typeof avalancheBulletinSchema>;

export const avalancheRegionSchema = z.object({
  /** Of the European warning services, such as DE-BY-30 */
  id: z.string(),
  name: z.string(),
  /**
   * Its border: closed lines of `[longitude, latitude]`, holes among them. A
   * place inside an odd number of them is in the region.
   */
  rings: z.array(z.array(z.tuple([z.number(), z.number()]))),
});
export type AvalancheRegionDto = z.infer<typeof avalancheRegionSchema>;

export const avalancheBulletinListDtoSchema = z.object({
  regions: z.array(avalancheRegionSchema),
  /** The newest first, up to AVALANCHE_BULLETIN_DAYS for each region */
  bulletins: z.array(avalancheBulletinSchema),
  /** Some service could not be asked: a newer bulletin may be missing */
  incomplete: z.boolean(),
});
export type AvalancheBulletinListDto = z.infer<
  typeof avalancheBulletinListDtoSchema
>;
