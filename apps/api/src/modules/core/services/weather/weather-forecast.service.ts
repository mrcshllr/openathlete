import { z } from 'zod';

import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  ApiEnvSchemaType,
  WeatherForecastDto,
  WeatherForecastQuery,
  WeatherWarningDto,
} from '@openathlete/shared';

const TIMEOUT_MS = 8_000;
const MINUTE_MS = 60_000;
/** The models run every three hours, the warnings come at any time */
const FRESH_MS = 15 * MINUTE_MS;
const WARNINGS_FRESH_MS = 5 * MINUTE_MS;
/** Not again at once after a failure: the free quota may be used up */
const RETRY_MS = 2 * MINUTE_MS;
/** The watch drops a forecast after so long */
const USABLE_MS = 6 * 60 * MINUTE_MS;

/** One more than is given on: what falls is told at the end of its step */
const HOURS = 25;
const QUARTERS = 25;

const numbers = z.array(z.number().nullable());
const answerSchema = z.object({
  hourly: z.object({
    time: z.array(z.number()),
    temperature_2m: numbers,
    apparent_temperature: numbers,
    precipitation: numbers,
    snowfall: numbers,
    weather_code: numbers,
    wind_speed_10m: numbers,
    wind_direction_10m: numbers,
    wind_gusts_10m: numbers,
    freezing_level_height: numbers.optional(),
  }),
  minutely_15: z.object({
    time: z.array(z.number()),
    precipitation: numbers,
    snowfall: numbers,
    weather_code: numbers,
  }),
  daily: z.object({ sunrise: numbers, sunset: numbers }),
});
type Answer = z.infer<typeof answerSchema>;

const alertsSchema = z.object({
  alerts: z.array(
    z.object({
      alert_id: z.string(),
      event_code: z.number().nullish(),
      event_de: z.string().nullish(),
      headline_de: z.string().nullish(),
      severity: z.string().nullish(),
      onset: z.string(),
      expires: z.string().nullish(),
    }),
  ),
});

type Place = WeatherForecastQuery['places'][number];
type Forecast = Pick<
  WeatherForecastDto,
  'quarters' | 'sunrises' | 'sunsets'
> & { place: WeatherForecastDto['places'][number] };

interface Kept<T> {
  value: T;
  at: number;
}

/** The forecast for the watch, during a recording */
@Injectable()
export class WeatherForecastService {
  private readonly logger = new Logger(WeatherForecastService.name);
  private readonly forecasts = new Map<string, Kept<Forecast>>();
  private readonly warnings = new Map<
    string,
    Kept<Pick<WeatherForecastDto, 'warnings' | 'warningService'>>
  >();
  /** Asks no more until then */
  private pausedUntil = 0;
  private readonly forecastUrl: string;
  private readonly alertsUrl: string;

  constructor(config: ConfigService<ApiEnvSchemaType, true>) {
    const root = (url: string | undefined, usual: string) =>
      (url || usual).replace(/\/+$/, '');
    this.forecastUrl = `${root(config.get('OPEN_METEO_BASE_URL', { infer: true }), 'https://api.open-meteo.com')}/v1/forecast`;
    this.alertsUrl = `${root(config.get('BRIGHT_SKY_BASE_URL', { infer: true }), 'https://api.brightsky.dev')}/alerts`;
  }

  async forecast(
    asked: WeatherForecastQuery['places'],
    now = Date.now(),
  ): Promise<WeatherForecastDto> {
    const places = asked.map(rounded);
    const [found, warned] = await Promise.all([
      this.forecastsOf(places, now),
      this.warningsAt(places[0], now),
    ]);
    const { quarters, sunrises, sunsets } = found[0].value;
    return {
      fetchedAt: Math.floor(Math.min(...found.map(({ at }) => at)) / 1000),
      source: {
        name: 'Open-Meteo.com',
        website: 'https://open-meteo.com/',
        license: 'CC BY 4.0',
      },
      places: found.map(({ value }) => value.place),
      quarters,
      sunrises,
      sunsets,
      ...warned,
    };
  }

  /** The places nobody asked for lately, in one request */
  private async forecastsOf(
    places: Place[],
    now: number,
  ): Promise<Kept<Forecast>[]> {
    const missing = [
      ...new Map(places.map((place) => [place.join(), place])),
    ].filter(([key]) => now - (this.forecasts.get(key)?.at ?? 0) >= FRESH_MS);
    if (missing.length && now >= this.pausedUntil) {
      try {
        const answers = await this.ask(missing.map(([, place]) => place));
        missing.forEach(([key, place], index) =>
          keep(this.forecasts, key, {
            value: readForecast(answers[index], place),
            at: now,
          }),
        );
      } catch (error) {
        this.pausedUntil = now + RETRY_MS;
        this.logger.warn(`Weather forecast: ${messageOf(error)}`);
      }
    }
    return places.map((place) => {
      const known = this.forecasts.get(place.join());
      if (!known || now - known.at > USABLE_MS)
        throw new ServiceUnavailableException('No weather forecast');
      return known;
    });
  }

  private async ask(places: Place[]): Promise<Answer[]> {
    const url = new URL(this.forecastUrl);
    const parameters = {
      latitude: places.map(([latitude]) => latitude),
      longitude: places.map(([, longitude]) => longitude),
      elevation: places.map(([, , altitude]) => altitude),
      hourly: [
        'temperature_2m',
        'apparent_temperature',
        'precipitation',
        'snowfall',
        'weather_code',
        'wind_speed_10m',
        'wind_direction_10m',
        'wind_gusts_10m',
        'freezing_level_height',
      ],
      minutely_15: ['precipitation', 'snowfall', 'weather_code'],
      daily: ['sunrise', 'sunset'],
      forecast_hours: HOURS,
      forecast_minutely_15: QUARTERS,
      forecast_days: 2,
      timeformat: 'unixtime',
      timezone: 'UTC',
    };
    for (const [name, value] of Object.entries(parameters))
      url.searchParams.set(name, String(value));
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }
    const body: unknown = await response.json();
    // A single place comes without the list
    const answers = z
      .array(answerSchema)
      .parse(Array.isArray(body) ? body : [body]);
    if (answers.length !== places.length)
      throw new Error('Open-Meteo left out places');
    return answers;
  }

  /** Never fails: the forecast is worth showing without them */
  private async warningsAt(
    [latitude, longitude]: Place,
    now: number,
  ): Promise<Pick<WeatherForecastDto, 'warnings' | 'warningService'>> {
    const key = `${latitude},${longitude}`;
    let known = this.warnings.get(key);
    if (!known || now - known.at >= WARNINGS_FRESH_MS) {
      try {
        known = {
          value: await this.askWarnings(latitude, longitude),
          at: now,
        };
        keep(this.warnings, key, known);
      } catch (error) {
        this.logger.warn(`Weather warnings: ${messageOf(error)}`);
        return { warnings: [], warningService: 'failed' };
      }
    }
    return {
      ...known.value,
      warnings: known.value.warnings.filter(
        ({ expires }) => expires === null || expires * 1000 > now,
      ),
    };
  }

  private async askWarnings(latitude: number, longitude: number) {
    const response = await fetch(
      `${this.alertsUrl}?lat=${latitude}&lon=${longitude}`,
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    if (!response.ok) await response.body?.cancel().catch(() => undefined);
    // Outside Germany
    if (response.status === 404)
      return { warnings: [], warningService: 'none' as const };
    if (!response.ok) throw new Error(`Bright Sky HTTP ${response.status}`);
    const { alerts } = alertsSchema.parse(await response.json());
    return {
      warningService: 'dwd' as const,
      warnings: alerts
        .map((alert): WeatherWarningDto => {
          const event = alert.event_de ?? alert.headline_de ?? 'Unwetter';
          return {
            id: alert.alert_id,
            event,
            headline: alert.headline_de ?? event,
            isThunderstorm: /gewitter/i.test(event),
            severity: alert.severity ?? null,
            onset: seconds(alert.onset),
            expires: alert.expires ? seconds(alert.expires) : null,
          };
        })
        .sort((a, b) => a.onset - b.onset),
    };
  }
}

const seconds = (date: string) => Math.floor(Date.parse(date) / 1000);

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'failed';

/**
 * To about 2 km, the grid of the finest model, and 50 m: walking on does not
 * ask anew each time, and the services learn no more than they need
 */
const rounded = ([latitude, longitude, altitude]: Place): Place => [
  Number((Math.round(latitude / 0.02) * 0.02).toFixed(2)),
  Number((Math.round(longitude / 0.02) * 0.02).toFixed(2)),
  Math.round(altitude / 50) * 50 || 0,
];

function keep<T>(store: Map<string, T>, key: string, value: T) {
  store.delete(key);
  store.set(key, value);
  if (store.size > 500) store.delete(store.keys().next().value!);
}

const isNumber = (value: number | null | undefined): value is number =>
  typeof value === 'number';

/**
 * Open-Meteo tells what fell, and the strongest gust, at the end of each
 * step; here each step says what comes from its beginning on
 */
function readForecast(
  { hourly, minutely_15: quarterly, daily }: Answer,
  [, , altitude]: Place,
): Forecast {
  const falling = (
    of: Pick<Answer['minutely_15'], 'precipitation' | 'snowfall'> & {
      weather_code: (number | null)[];
    },
    index: number,
  ) => ({
    precipitation: of.precipitation[index + 1] ?? 0,
    snowfall: of.snowfall[index + 1] ?? 0,
    code: of.weather_code[index + 1] ?? of.weather_code[index] ?? 0,
  });
  const hours = hourly.time.slice(0, -1).flatMap((time, index) => {
    const temperature = hourly.temperature_2m[index];
    const wind = hourly.wind_speed_10m[index];
    if (!isNumber(temperature) || !isNumber(wind)) return [];
    return [
      {
        time,
        ...falling(hourly, index),
        temperature,
        feelsLike: hourly.apparent_temperature[index] ?? temperature,
        wind,
        windDirection: hourly.wind_direction_10m[index] ?? 0,
        gusts: hourly.wind_gusts_10m[index + 1] ?? wind,
        freezingLevel: hourly.freezing_level_height?.[index] ?? null,
      },
    ];
  });
  if (!hours.length) throw new Error('Open-Meteo sent no hours');
  return {
    place: { altitude, hours },
    quarters: quarterly.time
      .slice(0, -1)
      .map((time, index) => ({ time, ...falling(quarterly, index) })),
    sunrises: daily.sunrise.filter(isNumber),
    sunsets: daily.sunset.filter(isNumber),
  };
}
