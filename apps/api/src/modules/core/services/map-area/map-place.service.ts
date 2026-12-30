import { z } from 'zod';

import { BadGatewayException, Injectable, Logger } from '@nestjs/common';

import { MapPlaceDto, MapPlaceQuery } from '@openathlete/shared';

import { MapPackageService } from './map-package.service';

/** OpenStreetMap's own search. Its rules: no search while typing, 1 a second */
const SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const TIMEOUT_MS = 10_000;
const PAUSE_MS = 1_000;
const RESULTS = 8;

const answerSchema = z.array(
  z.object({
    lat: z.coerce.number(),
    lon: z.coerce.number(),
    name: z.string().optional(),
    display_name: z.string(),
  }),
);

/** Finds a place by its name, to choose a map area around it */
@Injectable()
export class MapPlaceService {
  private readonly logger = new Logger(MapPlaceService.name);
  private turn: Promise<unknown> = Promise.resolve();

  constructor(private readonly packages: MapPackageService) {}

  async search({ q, lang }: MapPlaceQuery): Promise<MapPlaceDto[]> {
    const regions = MapPackageService.regions(await this.packages.index());
    if (!regions.length) return [];
    const query = new URLSearchParams({
      q,
      format: 'jsonv2',
      limit: String(RESULTS),
      viewbox: [
        Math.min(...regions.map(({ bbox }) => bbox[0])),
        Math.min(...regions.map(({ bbox }) => bbox[1])),
        Math.max(...regions.map(({ bbox }) => bbox[2])),
        Math.max(...regions.map(({ bbox }) => bbox[3])),
      ].join(','),
      bounded: '1',
      ...(lang && { 'accept-language': lang }),
    });
    const before = this.turn;
    let next!: () => void;
    this.turn = new Promise<void>((resolve) => (next = resolve));
    await before;
    setTimeout(next, PAUSE_MS).unref();
    try {
      const response = await fetch(`${SEARCH_URL}?${query}`, {
        headers: {
          'User-Agent':
            'OpenAthlete (+https://github.com/openathleteorg/openathlete)',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return answerSchema
        .parse(await response.json())
        .map(({ lat, lon, name, display_name }) => {
          const [first, ...rest] = display_name.split(', ');
          return {
            name: name || first,
            detail: rest.slice(0, 3).join(', '),
            latlng: [lat, lon],
          };
        });
    } catch (error) {
      // Not what was searched for: it tells where somebody is
      this.logger.warn(
        `Place search: ${error instanceof Error ? error.name : 'failed'}`,
      );
      throw new BadGatewayException('PLACE_SEARCH_UNAVAILABLE');
    }
  }
}
