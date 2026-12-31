import { z } from 'zod';

/** The athlete's place, and those ahead on their route */
export const WEATHER_FORECAST_MAX_PLACES = 12;

const placeSchema = z.tuple([
  z.number().min(-90).max(90),
  z.number().min(-180).max(180),
  z.number().min(-500).max(9000),
]);

export const weatherForecastQuerySchema = z.object({
  /**
   * `latitude,longitude,altitude`, several with `;` between them. The first is
   * where the athlete is.
   */
  places: z
    .string()
    .max(600)
    .transform((value) =>
      value
        .split(';')
        .map((place) =>
          place
            .split(',')
            .map((part) => (part.trim() ? Number(part) : Number.NaN)),
        ),
    )
    .pipe(z.array(placeSchema).min(1).max(WEATHER_FORECAST_MAX_PLACES)),
});
export type WeatherForecastQuery = z.infer<typeof weatherForecastQuerySchema>;

/** What falls from `time` on until the next one, seconds since 1970 */
const fallingSchema = z.object({
  time: z.number().int(),
  /** Rain and melted snow, mm */
  precipitation: z.number(),
  /** Of it as snow, cm */
  snowfall: z.number(),
  /** WMO code 4677, as Open-Meteo simplifies it */
  code: z.number().int(),
});

export const weatherHourSchema = fallingSchema.extend({
  /** At `time`, as is the wind, °C */
  temperature: z.number(),
  feelsLike: z.number(),
  /** km/h, 10 m above the ground */
  wind: z.number(),
  /** Degrees the wind comes from */
  windDirection: z.number(),
  /** The strongest in this hour, km/h */
  gusts: z.number(),
  /** Metres above sea level; null where the model has none */
  freezingLevel: z.number().nullable(),
});
export type WeatherHourDto = z.infer<typeof weatherHourSchema>;

export const weatherWarningSchema = z.object({
  id: z.string(),
  /** The service's own words, German */
  event: z.string(),
  headline: z.string(),
  isThunderstorm: z.boolean(),
  /** minor, moderate, severe or extreme */
  severity: z.string().nullable(),
  /** Seconds since 1970 */
  onset: z.number().int(),
  /** Null until the service lifts it */
  expires: z.number().int().nullable(),
});
export type WeatherWarningDto = z.infer<typeof weatherWarningSchema>;

export const weatherForecastDtoSchema = z.object({
  /** When the oldest part of it came from its source, seconds since 1970 */
  fetchedAt: z.number().int(),
  /** To be named with it */
  source: z.object({
    name: z.string(),
    website: z.string(),
    license: z.string(),
  }),
  /** As asked, the first with the next hours in steps of 15 minutes */
  places: z.array(
    z.object({
      /** What the temperatures are for: rounded, as is the place */
      altitude: z.number(),
      hours: z.array(weatherHourSchema),
    }),
  ),
  quarters: z.array(fallingSchema),
  /** Seconds since 1970, of today and tomorrow; empty in the polar night */
  sunsets: z.array(z.number().int()),
  sunrises: z.array(z.number().int()),
  /** Official ones for the first place */
  warnings: z.array(weatherWarningSchema),
  /**
   * `none`: no service we can ask warns there, which holds outside Germany;
   * `failed`: it did not answer. Neither means that there is no warning.
   */
  warningService: z.enum(['dwd', 'none', 'failed']),
});
export type WeatherForecastDto = z.infer<typeof weatherForecastDtoSchema>;
