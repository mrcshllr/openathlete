import { ConfigService } from '@nestjs/config';

import {
  ApiEnvSchemaType,
  WeatherForecastQuery,
  weatherForecastDtoSchema,
  weatherForecastQuerySchema,
} from '@openathlete/shared';

import { WeatherForecastService } from './weather-forecast.service';

const NOW = Date.parse('2026-12-31T12:05:00Z');
const START = Date.parse('2026-12-31T12:00:00Z') / 1000;

const steps = (count: number, value: (index: number) => number | null) =>
  Array.from({ length: count }, (_, index) => value(index));

/** Snow falls from 13:00 on, told at 14:00 */
const answer = () => ({
  hourly: {
    time: steps(25, (i) => START + i * 3600),
    temperature_2m: steps(25, (i) => -3 - i / 10),
    apparent_temperature: steps(25, () => -10),
    precipitation: steps(25, (i) => (i >= 2 ? 1.4 : 0)),
    snowfall: steps(25, (i) => (i >= 2 ? 1 : 0)),
    weather_code: steps(25, (i) => (i >= 2 ? 73 : 3)),
    wind_speed_10m: steps(25, () => 28),
    wind_direction_10m: steps(25, () => 220),
    wind_gusts_10m: steps(25, (i) => 40 + i),
    freezing_level_height: steps(25, (i) => (i ? 1080 : null)),
  },
  minutely_15: {
    time: steps(25, (i) => START + i * 900),
    precipitation: steps(25, (i) => (i >= 5 ? 0.3 : 0)),
    snowfall: steps(25, (i) => (i >= 5 ? 0.2 : 0)),
    weather_code: steps(25, (i) => (i >= 5 ? 73 : 3)),
  },
  daily: { sunrise: [START - 18000, START + 68400], sunset: [START + 12780] },
});

const alert = (event_de: string, onset: string, expires: string | null) => ({
  alert_id: event_de,
  event_de,
  headline_de: `Amtliche WARNUNG vor ${event_de}`,
  severity: 'moderate',
  onset,
  expires,
});

const HERE: WeatherForecastQuery['places'] = [[47.4931, 11.0957, 1712]];

describe('WeatherForecastService', () => {
  const fetchMock = jest.fn<Promise<Response>, [URL | string]>();
  let forecastStatus: number;
  let alerts: { status: number; body: unknown };
  let env: Partial<ApiEnvSchemaType>;
  const service = () =>
    new WeatherForecastService({
      get: (name: keyof ApiEnvSchemaType) => env[name],
    } as unknown as ConfigService<ApiEnvSchemaType, true>);
  const asked = (part: string) =>
    fetchMock.mock.calls
      .map(([url]) => new URL(url))
      .filter((url) => url.pathname.endsWith(part));

  beforeEach(() => {
    env = {};
    forecastStatus = 200;
    alerts = { status: 200, body: { alerts: [] } };
    fetchMock.mockReset().mockImplementation(async (input) => {
      const url = new URL(input);
      if (url.pathname === '/alerts')
        return Response.json(alerts.body, { status: alerts.status });
      const count = url.searchParams.get('latitude')!.split(',').length;
      return Response.json(
        count === 1 ? answer() : steps(count, () => 0).map(answer),
        {
          status: forecastStatus,
        },
      );
    });
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock as typeof fetch);
  });
  afterEach(() => jest.restoreAllMocks());

  it('tells what comes from the beginning of each step on', async () => {
    const found = await service().forecast(HERE, NOW);
    expect(weatherForecastDtoSchema.parse(found)).toEqual(found);
    const [{ altitude, hours }] = found.places;
    expect(altitude).toBe(1700);
    expect(hours).toHaveLength(24);
    expect(hours[0]).toMatchObject({
      time: START,
      temperature: -3,
      precipitation: 0,
      code: 3,
      gusts: 41,
      freezingLevel: null,
    });
    expect(hours[1]).toMatchObject({
      time: START + 3600,
      precipitation: 1.4,
      snowfall: 1,
      code: 73,
    });
    expect(found.quarters.find((step) => step.precipitation > 0)?.time).toBe(
      START + 3600,
    );
    expect(found).toMatchObject({
      fetchedAt: NOW / 1000,
      warningService: 'dwd',
      sunsets: [START + 12780],
    });
  });

  it('asks for all places at once, rounded, and each only when it is old', async () => {
    const weather = service();
    const places: WeatherForecastQuery['places'] = [
      ...HERE,
      [47.4399, 11.0501, 2031],
      // The same as the first after rounding
      [47.4999, 11.0999, 1690],
    ];
    const found = await weather.forecast(places, NOW);
    expect(found.places.map(({ altitude }) => altitude)).toEqual([
      1700, 2050, 1700,
    ]);
    const [{ searchParams }] = asked('/v1/forecast');
    expect(searchParams.get('latitude')).toBe('47.5,47.44');
    expect(searchParams.get('longitude')).toBe('11.1,11.06');
    expect(searchParams.get('elevation')).toBe('1700,2050');

    await weather.forecast(HERE, NOW + 14 * 60_000);
    expect(asked('/v1/forecast')).toHaveLength(1);
    await weather.forecast(HERE, NOW + 15 * 60_000);
    expect(asked('/v1/forecast')).toHaveLength(2);
  });

  it('keeps an older forecast with its time while Open-Meteo fails', async () => {
    const weather = service();
    await weather.forecast(HERE, NOW);
    forecastStatus = 429;
    const later = NOW + 60 * 60_000;
    expect((await weather.forecast(HERE, later)).fetchedAt).toBe(NOW / 1000);
    // Not at once again
    await weather.forecast(HERE, later + 60_000);
    expect(asked('/v1/forecast')).toHaveLength(2);
    await expect(
      weather.forecast(HERE, NOW + 7 * 60 * 60_000),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('gives the official warnings until they end', async () => {
    alerts.body = {
      alerts: [
        alert('SCHWERES GEWITTER', '2026-12-31T14:30:00+00:00', null),
        alert(
          'STURMBÖEN',
          '2026-12-31T07:00:00+00:00',
          '2026-12-31T12:07:00+00:00',
        ),
      ],
    };
    const weather = service();
    const { warnings } = await weather.forecast(HERE, NOW);
    expect(warnings.map(({ event }) => event)).toEqual([
      'STURMBÖEN',
      'SCHWERES GEWITTER',
    ]);
    expect(warnings[1]).toMatchObject({
      isThunderstorm: true,
      onset: Date.parse('2026-12-31T14:30:00Z') / 1000,
      expires: null,
    });
    const later = await weather.forecast(HERE, NOW + 3 * 60_000);
    expect(later.warnings).toHaveLength(1);
    expect(asked('/alerts')).toHaveLength(1);
  });

  it('says when nobody warns there, and when the service fails', async () => {
    alerts = { status: 404, body: { detail: 'not covered' } };
    expect((await service().forecast(HERE, NOW)).warningService).toBe('none');
    alerts = { status: 500, body: {} };
    expect((await service().forecast(HERE, NOW)).warningService).toBe('failed');
  });

  it('asks the servers of the instance', async () => {
    env = {
      OPEN_METEO_BASE_URL: 'http://weather:8080/',
      BRIGHT_SKY_BASE_URL: 'http://sky:5000',
    };
    await service().forecast(HERE, NOW);
    expect(asked('/v1/forecast')[0].host).toBe('weather:8080');
    expect(asked('/alerts')[0].host).toBe('sky:5000');
  });

  it('refuses places that are none', () => {
    const read = (places: string) =>
      weatherForecastQuerySchema.safeParse({ places });
    expect(read('47.5,11.1,1700;47.4,11,2030').data?.places).toEqual([
      [47.5, 11.1, 1700],
      [47.4, 11, 2030],
    ]);
    for (const bad of ['', '47.5,11.1', '47.5,,1700', '95,11,0', 'a,b,c'])
      expect(read(bad).success).toBe(false);
    expect(read(Array(13).fill('47,11,0').join(';')).success).toBe(false);
  });
});
