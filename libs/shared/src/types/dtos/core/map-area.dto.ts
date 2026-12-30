import { z } from 'zod';

import { MAX_MAP_AREA_KM, mapBoundsSize } from '../../../utils/map-area';
import { ROUTE_MAP_WIDTHS } from '../../../utils/route-map';

/** Areas an athlete can keep */
export const MAX_MAP_AREAS = 20;

/**
 * What the watch marks on an area's map, by what an athlete looks for. The
 * kinds of the package behind each are listed in the watch app (MapPlace).
 */
export const MAP_POI_CATEGORIES = [
  'WATER',
  'SUMMIT',
  'FOOD',
  'STOP',
  'OTHER',
] as const;
export const mapPoiCategorySchema = z.enum(MAP_POI_CATEGORIES);
export type MapPoiCategory = z.infer<typeof mapPoiCategorySchema>;
export const DEFAULT_MAP_POIS: MapPoiCategory[] = [
  'WATER',
  'SUMMIT',
  'FOOD',
  'STOP',
];

/** [west, south, east, north] */
export const mapBoundsSchema = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-85).max(85),
  z.number().min(-180).max(180),
  z.number().min(-85).max(85),
]);

/** A rectangle, or a strip along one of the athlete's routes */
export const mapAreaShapeSchema = z.union([
  z.strictObject({
    bbox: mapBoundsSchema
      .refine(([west, south, east, north]) => west < east && south < north, {
        message: 'West before east, south before north',
      })
      .refine(
        (bbox) => {
          const { width, height } = mapBoundsSize(bbox);
          // The app draws to the pixel, not to the metre
          return Math.max(width, height) <= MAX_MAP_AREA_KM * 1.01;
        },
        { message: 'MAP_AREA_TOO_LARGE' },
      ),
  }),
  z.strictObject({
    routeId: z.number().int().positive(),
    /** Metres covered on each side of the route */
    width: z
      .number()
      .int()
      .refine((width) =>
        (ROUTE_MAP_WIDTHS as readonly number[]).includes(width),
      ),
  }),
]);
export type MapAreaShapeDto = z.infer<typeof mapAreaShapeSchema>;

const nameSchema = z.string().trim().min(1).max(60);
const poisSchema = z
  .array(mapPoiCategorySchema)
  .max(MAP_POI_CATEGORIES.length)
  .transform((pois) => MAP_POI_CATEGORIES.filter((poi) => pois.includes(poi)));

export const createMapAreaDtoSchema = z.object({
  name: nameSchema,
  pois: poisSchema.default(DEFAULT_MAP_POIS),
  shape: mapAreaShapeSchema,
});
export type CreateMapAreaDto = z.infer<typeof createMapAreaDtoSchema>;

/** Name and places change at once; another shape cuts the map anew */
export const updateMapAreaDtoSchema = z.object({
  name: nameSchema.optional(),
  pois: poisSchema.optional(),
  shape: mapAreaShapeSchema.optional(),
});
export type UpdateMapAreaDto = z.infer<typeof updateMapAreaDtoSchema>;

export const mapSourceSchema = z.object({
  name: z.string(),
  producer: z.string(),
  license: z.string(),
  website: z.string(),
});
export type MapSourceDto = z.infer<typeof mapSourceSchema>;

export const mapAreaDtoSchema = z.object({
  mapAreaId: z.number(),
  name: z.string(),
  pois: z.array(mapPoiCategorySchema),
  bbox: mapBoundsSchema,
  /** The strip's route, null for a rectangle or once the route is deleted */
  routeId: z.number().nullable(),
  /** Metres on each side of the route; null for a rectangle */
  width: z.number().nullable(),
  status: z.enum(['BUILDING', 'READY', 'FAILED']),
  /** OUTSIDE: no package covers it. SOURCE: the packages cannot be reached */
  failure: z.enum(['OUTSIDE', 'SOURCE']).nullable(),
  /** Percent of the cutting on the server */
  progress: z.number(),
  /** Changes with each cut: a watch holding another one has an old map */
  version: z.string(),
  /** Of the two files, 0 until they are cut */
  mapBytes: z.number(),
  heightBytes: z.number(),
  /** The day the OpenStreetMap data is from */
  dataFrom: z.string().nullable(),
  /** To be named with the map, as the licences ask */
  sources: z.array(mapSourceSchema),
  /** What the watch last said of its copy; null until it did */
  watch: z
    .object({
      version: z.string(),
      /** Percent loaded; 100 once it can be used */
      progress: z.number(),
      at: z.string(),
    })
    .nullable(),
});
export type MapAreaDto = z.infer<typeof mapAreaDtoSchema>;

/** Drawn from data, or the pictures of the official maps */
export const watchMapKindSchema = z.enum(['VECTOR', 'PICTURE']);
export type WatchMapKind = z.infer<typeof watchMapKindSchema>;

export const watchMapSettingsSchema = z.object({
  kind: watchMapKindSchema,
  /** Null while nobody has chosen */
  changedAt: z.string().nullable(),
});
export type WatchMapSettingsDto = z.infer<typeof watchMapSettingsSchema>;

export const saveWatchMapSettingsDtoSchema = z.object({
  kind: watchMapKindSchema,
  /** When the watch changed it, perhaps without a network; default now */
  changedAt: z.string().datetime({ offset: true }).optional(),
});
export type SaveWatchMapSettingsDto = z.infer<
  typeof saveWatchMapSettingsDtoSchema
>;

export const mapAreaListDtoSchema = z.object({
  areas: z.array(mapAreaDtoSchema),
  settings: watchMapSettingsSchema,
});
export type MapAreaListDto = z.infer<typeof mapAreaListDtoSchema>;

/** What the watch holds */
export const reportMapAreasDtoSchema = z.object({
  areas: z
    .array(
      z.object({
        mapAreaId: z.number().int().positive(),
        version: z.string().max(40),
        progress: z.number().int().min(0).max(100),
      }),
    )
    .max(200),
});
export type ReportMapAreasDto = z.infer<typeof reportMapAreasDtoSchema>;

/** Where there are maps */
export const mapCoverageDtoSchema = z.object({
  regions: z.array(z.object({ name: z.string(), bbox: mapBoundsSchema })),
});
export type MapCoverageDto = z.infer<typeof mapCoverageDtoSchema>;

export const mapPlaceQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  lang: z.string().max(10).optional(),
});
export type MapPlaceQuery = z.infer<typeof mapPlaceQuerySchema>;

export const mapPlaceDtoSchema = z.object({
  name: z.string(),
  /** District, state: tells places of one name apart */
  detail: z.string(),
  latlng: z.tuple([z.number(), z.number()]),
});
export type MapPlaceDto = z.infer<typeof mapPlaceDtoSchema>;
