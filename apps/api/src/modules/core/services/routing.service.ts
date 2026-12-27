import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  ApiEnvSchemaType,
  MAX_ROUTE_LEG_METRES,
  RouteLegDto,
  RouteLegQuery,
  RoutePlanProfile,
  metresBetween,
} from '@openathlete/shared';

type Position = [number, number];

/** BRouter's own profiles, which its image carries */
const PROFILES: Record<RoutePlanProfile, string> = {
  HIKING: 'hiking-mountain',
  MTB: 'mtb',
  BIKE: 'trekking',
  ROAD: 'fastbike',
};
/** A long way through the mountains takes seconds, on a small NAS more */
const TIMEOUT_MS = 60_000;
/**
 * BRouter gives up the search it has run longest when more arrive than it has
 * threads (MAXTHREADS, 4 in the compose file): the others wait here instead.
 */
const SEARCHES = 2;
/** The altitude of a way further off says nothing about the point */
const ALTITUDE_REACH_M = 300;

/** Finds the way between two points of a planned route, with BRouter */
@Injectable()
export class RoutingService {
  private readonly logger = new Logger(RoutingService.name);
  private readonly url: string | undefined;
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(config: ConfigService<ApiEnvSchemaType, true>) {
    this.url = config.get('BROUTER_URL', { infer: true })?.replace(/\/+$/, '');
  }

  get available(): boolean {
    return Boolean(this.url);
  }

  async leg({
    profile,
    from,
    to,
    straight,
  }: RouteLegQuery): Promise<RouteLegDto> {
    if (!this.url) throw new ServiceUnavailableException('ROUTING_OFF');
    if (metresBetween(from, to) > MAX_ROUTE_LEG_METRES)
      throw new UnprocessableEntityException('ROUTING_TOO_FAR');
    if (!straight) return { line: await this.search(profile, from, to) };
    const [start, end] = await Promise.all([
      this.altitude(from),
      this.altitude(to),
    ]);
    return {
      line: [
        [...from, start],
        [...to, end],
      ],
    };
  }

  /**
   * The altitude at a point: that of the nearest path, since BRouter knows
   * no other. Null far from any; the line then takes it from its neighbours.
   */
  private async altitude(at: Position): Promise<number | null> {
    try {
      const [[latitude, longitude, altitude]] = await this.search(
        'HIKING',
        at,
        at,
      );
      return metresBetween(at, [latitude, longitude]) <= ALTITUDE_REACH_M
        ? altitude
        : null;
    } catch (error) {
      if (error instanceof UnprocessableEntityException) return null;
      throw error;
    }
  }

  private async search(
    profile: RoutePlanProfile,
    from: Position,
    to: Position,
  ): Promise<RouteLegDto['line']> {
    await this.turn();
    try {
      return await this.ask(profile, from, to);
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  }

  private async turn(): Promise<void> {
    while (this.running >= SEARCHES)
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.running++;
  }

  private async ask(
    profile: RoutePlanProfile,
    from: Position,
    to: Position,
  ): Promise<RouteLegDto['line']> {
    const place = ([latitude, longitude]: Position) =>
      `${longitude.toFixed(6)},${latitude.toFixed(6)}`;
    const query = new URLSearchParams({
      lonlats: `${place(from)}|${place(to)}`,
      profile: PROFILES[profile],
      alternativeidx: '0',
      format: 'geojson',
    });
    let status: number;
    let body: string;
    try {
      const response = await fetch(`${this.url}/brouter?${query}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      body = await response.text();
    } catch (error) {
      this.logger.warn(`BRouter does not answer: ${error}`);
      throw new ServiceUnavailableException('ROUTING_UNAVAILABLE');
    }
    if (status !== 200) {
      // BRouter tells its reasons in words only
      if (/datafile .* not found/.test(body))
        throw new UnprocessableEntityException('ROUTING_NO_DATA');
      if (/not mapped|island|no track found/.test(body))
        throw new UnprocessableEntityException('ROUTING_NO_PATH');
      this.logger.warn(`BRouter answers ${status}: ${body.slice(0, 200)}`);
      throw new BadGatewayException('ROUTING_FAILED');
    }
    const line = lineOf(body);
    if (!line) {
      this.logger.warn(`BRouter sent no line: ${body.slice(0, 200)}`);
      throw new BadGatewayException('ROUTING_FAILED');
    }
    return line;
  }
}

/** The line in BRouter's GeoJSON, whose positions start with the longitude */
function lineOf(body: string): RouteLegDto['line'] | null {
  let coordinates: unknown;
  try {
    coordinates = JSON.parse(body)?.features?.[0]?.geometry?.coordinates;
  } catch {
    return null;
  }
  if (!Array.isArray(coordinates) || !coordinates.length) return null;
  const line: RouteLegDto['line'] = [];
  for (const position of coordinates as unknown[]) {
    if (!Array.isArray(position)) return null;
    const [longitude, latitude, altitude] = position as unknown[];
    if (typeof longitude !== 'number' || typeof latitude !== 'number')
      return null;
    line.push([
      latitude,
      longitude,
      typeof altitude === 'number' ? altitude : null,
    ]);
  }
  return line;
}
