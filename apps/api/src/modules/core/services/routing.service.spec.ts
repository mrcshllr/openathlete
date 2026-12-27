import { ConfigService } from '@nestjs/config';

import { RouteLegQuery } from '@openathlete/shared';

import { RoutingService } from './routing.service';

const service = (url?: string) =>
  new RoutingService({ get: () => url } as unknown as ConstructorParameters<
    typeof RoutingService
  >[0] &
    ConfigService<never, true>);

const leg: RouteLegQuery = {
  profile: 'HIKING',
  from: [47.4917, 11.0955],
  to: [47.4211, 10.9862],
  straight: false,
};
const geojson = (coordinates: number[][]) =>
  JSON.stringify({ features: [{ geometry: { coordinates } }] });

describe('RoutingService', () => {
  const realFetch = global.fetch;
  let asked: URL[];
  let answer: (url: URL) => Promise<Response> | Response;

  beforeEach(() => {
    asked = [];
    answer = () =>
      new Response(
        geojson([
          [11.0955, 47.4917, 703.5],
          [10.9862, 47.4211, 2942.25],
        ]),
      );
    global.fetch = (async (input: string) => {
      const url = new URL(input);
      asked.push(url);
      return answer(url);
    }) as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('asks nobody without BRouter', async () => {
    expect(service().available).toBe(false);
    await expect(service().leg(leg)).rejects.toThrow('ROUTING_OFF');
    expect(asked).toEqual([]);
  });

  it('turns the line of BRouter around: latitude first', async () => {
    expect(await service('http://brouter:17777/').leg(leg)).toEqual({
      line: [
        [47.4917, 11.0955, 703.5],
        [47.4211, 10.9862, 2942.25],
      ],
    });
    expect(asked[0].href).toContain('http://brouter:17777/brouter?');
    expect(asked[0].searchParams.get('lonlats')).toBe(
      '11.095500,47.491700|10.986200,47.421100',
    );
    expect(asked[0].searchParams.get('profile')).toBe('hiking-mountain');
  });

  it('draws straight with the altitudes of the paths close by', async () => {
    answer = (url) => {
      const [at] = url.searchParams.get('lonlats')!.split('|');
      const [longitude, latitude] = at.split(',').map(Number);
      // The second point lies far from any path
      return new Response(
        geojson([
          longitude > 11
            ? [longitude, latitude, 700]
            : [longitude + 0.01, latitude, 2500],
        ]),
      );
    };
    expect(await service('http://b').leg({ ...leg, straight: true })).toEqual({
      line: [
        [47.4917, 11.0955, 700],
        [47.4211, 10.9862, null],
      ],
    });
  });

  it.each([
    [400, 'datafile E5_N45.rd5 not found\n', 'ROUTING_NO_DATA'],
    [400, 'target island detected for section 0\n', 'ROUTING_NO_PATH'],
    [400, 'from-position not mapped in existing datafile', 'ROUTING_NO_PATH'],
    [500, 'lookup version mismatch', 'ROUTING_FAILED'],
    [200, 'no JSON', 'ROUTING_FAILED'],
  ])('tells why there is no way: %s %s', async (status, body, message) => {
    answer = () => new Response(body, { status });
    await expect(service('http://b').leg(leg)).rejects.toThrow(message);
  });

  it('says so when BRouter is away, and refuses a leg too long', async () => {
    answer = () => Promise.reject(new TypeError('fetch failed'));
    const routing = service('http://b');
    await expect(routing.leg(leg)).rejects.toThrow('ROUTING_UNAVAILABLE');
    asked = [];
    await expect(routing.leg({ ...leg, to: [50, 11] })).rejects.toThrow(
      'ROUTING_TOO_FAR',
    );
    expect(asked).toEqual([]);
  });

  it('runs two searches at a time, and all of them', async () => {
    const open: (() => void)[] = [];
    let most = 0;
    let running = 0;
    answer = async () => {
      most = Math.max(most, ++running);
      await new Promise<void>((resolve) => open.push(resolve));
      running--;
      return new Response(geojson([[11, 47, 700]]));
    };
    const routing = service('http://b');
    const all = Promise.all(Array.from({ length: 7 }, () => routing.leg(leg)));
    const timer = setInterval(() => open.shift()?.(), 1);
    expect(await all).toHaveLength(7);
    clearInterval(timer);
    expect(most).toBe(2);
    expect(asked).toHaveLength(7);
  });
});
