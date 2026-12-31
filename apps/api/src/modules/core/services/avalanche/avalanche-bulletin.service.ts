import { z } from 'zod';

import { ForbiddenException, Injectable, Logger } from '@nestjs/common';

import {
  AVALANCHE_BULLETIN_DAYS,
  AvalancheBulletinListDto,
  AvalancheBulletinQuery,
  AvalancheRegionDto,
  MapBounds,
  mapBoundsSchema,
} from '@openathlete/shared';

import { AuthUser } from 'src/modules/auth/decorators/user.decorator';
import { PrismaService } from 'src/modules/prisma/services/prisma.service';

import {
  AVALANCHE_SERVICES,
  AvalancheService,
  ParsedBulletin,
  bulletinUrls,
  readBulletins,
} from '../../helpers/avalanche-bulletin';
import {
  Ring,
  regionTouches,
  simplifyRing,
} from '../../helpers/avalanche-region';

/** The borders of the warning regions, CC0 (gitlab.com/eaws/eaws-regions) */
const regionsUrl = (id: string) =>
  `https://regions.avalanches.org/micro-regions/${id}_micro-regions.geojson.json`;

const TIMEOUT_MS = 8_000;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** A bulletin can be replaced on its day; one of the past seldom is */
const FRESH_MS = 5 * MINUTE_MS;
const PAST_MS = 6 * 60 * MINUTE_MS;
/** Not again at once after a failure */
const RETRY_MS = MINUTE_MS;

const ring = z.array(z.tuple([z.number(), z.number()]).rest(z.number()));
const bordersSchema = z.object({
  features: z.array(
    z.object({
      properties: z.object({
        id: z.string(),
        start_date: z.string().nullish(),
        end_date: z.string().nullish(),
      }),
      geometry: z.discriminatedUnion('type', [
        z.object({ type: z.literal('Polygon'), coordinates: z.array(ring) }),
        z.object({
          type: z.literal('MultiPolygon'),
          coordinates: z.array(z.array(ring)),
        }),
      ]),
    }),
  ),
});

interface Region {
  id: string;
  from: string | null;
  to: string | null;
  bbox: MapBounds;
  rings: Ring[];
}

interface Kept<T> {
  value: T;
  /** When to ask again */
  until: number;
  /** The last try did not succeed: the value is from before, or empty */
  failed: boolean;
}

/** The avalanche bulletins for where the athlete has maps on the watch */
@Injectable()
export class AvalancheBulletinService {
  private readonly logger = new Logger(AvalancheBulletinService.name);
  private readonly borders = new Map<string, Promise<Kept<Region[]>>>();
  private readonly files = new Map<string, Promise<Kept<ParsedBulletin[]>>>();

  constructor(private readonly prisma: PrismaService) {}

  async list(
    user: AuthUser,
    { lang, bbox, areas: withAreas }: AvalancheBulletinQuery,
    now = new Date(),
  ): Promise<AvalancheBulletinListDto> {
    const boxes = [
      ...(withAreas === 'false' ? [] : await this.areasOf(user)),
      ...(bbox ? [bbox] : []),
    ];
    if (!boxes.length) return { regions: [], bulletins: [], incomplete: false };

    const found = await Promise.all(
      AVALANCHE_SERVICES.map((service) => this.of(service, boxes, lang, now)),
    );
    return {
      regions: found.flatMap(({ regions }) => regions),
      bulletins: found.flatMap(({ bulletins }) => bulletins),
      incomplete: found.some(({ incomplete }) => incomplete),
    };
  }

  private async areasOf(user: AuthUser): Promise<MapBounds[]> {
    const athleteId = user.athlete?.athleteId;
    if (!athleteId) throw new ForbiddenException('Only an athlete has maps');
    const areas = await this.prisma.mapArea.findMany({
      where: { athleteId },
      select: { bbox: true },
    });
    return areas.map((area) => mapBoundsSchema.parse(area.bbox));
  }

  private async of(
    service: AvalancheService,
    boxes: MapBounds[],
    lang: string,
    now: Date,
  ): Promise<AvalancheBulletinListDto> {
    const today = now.toISOString().slice(0, 10);
    const borders = await this.kept(
      this.borders,
      service.id,
      7 * DAY_MS,
      () => this.loadBorders(service),
      [],
      now,
    );
    const regions = borders.value.filter(
      ({ from, to, bbox, rings }) =>
        (from ?? '') <= today &&
        today < (to ?? '9999') &&
        boxes.some((box) => overlaps(box, bbox) && regionTouches(rings, box)),
    );
    if (!regions.length)
      return { regions: [], bulletins: [], incomplete: borders.failed };

    // Published in the afternoon for the day after, which it is filed under
    const days = Array.from({ length: AVALANCHE_BULLETIN_DAYS + 1 }, (_, i) =>
      new Date(now.getTime() + (1 - i) * DAY_MS).toISOString().slice(0, 10),
    );
    const files = await Promise.all(
      days.map((day) =>
        this.kept(
          this.files,
          `${service.id} ${day} ${lang}`,
          day < today ? PAST_MS : FRESH_MS,
          () => this.loadBulletins(service, day, lang),
          [],
          now,
        ),
      ),
    );

    const all = files
      .flatMap(({ value }) => value)
      .sort(
        (a, b) =>
          b.validTo.localeCompare(a.validTo) ||
          b.publishedAt.localeCompare(a.publishedAt),
      );
    // For each region the newest ones, a day counting once
    const chosen = new Map<ParsedBulletin, string[]>();
    for (const { id } of regions) {
      const days = new Set<string>();
      for (const bulletin of all) {
        if (days.size === AVALANCHE_BULLETIN_DAYS) break;
        if (!bulletin.regionIds.includes(id) || days.has(bulletin.validTo))
          continue;
        days.add(bulletin.validTo);
        chosen.set(bulletin, [...(chosen.get(bulletin) ?? []), id]);
      }
    }
    const names = (id: string) =>
      all.find(({ regionNames }) => regionNames.has(id))?.regionNames.get(id);
    return {
      regions: regions.map(({ id, rings }): AvalancheRegionDto => ({
        id,
        name: names(id) ?? id,
        rings,
      })),
      bulletins: all.flatMap((bulletin) => {
        const regionIds = chosen.get(bulletin);
        if (!regionIds) return [];
        const { regionNames: _, ...rest } = bulletin;
        return [{ ...rest, regionIds }];
      }),
      incomplete: borders.failed || files.some(({ failed }) => failed),
    };
  }

  /** From memory while it is fresh; at a failure, what was there before */
  private async kept<T>(
    store: Map<string, Promise<Kept<T>>>,
    key: string,
    freshMs: number,
    load: () => Promise<{ value: T; failed?: boolean }>,
    empty: T,
    now: Date,
  ): Promise<Kept<T>> {
    const before = store.get(key);
    const known = await before;
    // Another request may have asked meanwhile
    if (store.get(key) !== before) return store.get(key)!;
    if (known && known.until > now.getTime()) return known;
    const asked = load().then(
      ({ value, failed = false }) => ({
        value,
        failed,
        until: now.getTime() + (failed ? RETRY_MS : freshMs),
      }),
      (error: unknown) => {
        this.logger.warn(
          `Avalanche bulletin ${key}: ${error instanceof Error ? error.message : 'failed'}`,
        );
        return {
          value: known?.value ?? empty,
          failed: true,
          until: now.getTime() + RETRY_MS,
        };
      },
    );
    store.set(key, asked);
    if (store.size > 200) store.delete(store.keys().next().value!);
    return asked;
  }

  private async load(url: string): Promise<unknown | null> {
    const response = await fetch(url, {
      headers: {
        'User-Agent':
          'OpenAthlete (+https://github.com/openathleteorg/openathlete)',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // None published: before the afternoon for the next day, or in summer
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  /** From the next place only when one does not answer, not when it has none */
  private async loadFirst([url, ...others]: string[]): Promise<unknown | null> {
    try {
      return await this.load(url);
    } catch (error) {
      if (!others.length) throw error;
      const file = await this.loadFirst(others).catch(() => null);
      // "None" there does not tell that there is none here
      if (file === null) throw error;
      return file;
    }
  }

  private async loadBulletins(
    service: AvalancheService,
    day: string,
    lang: string,
  ) {
    const file = await this.loadFirst(bulletinUrls(service, day, lang));
    if (file === null) return { value: [] };
    const { bulletins, isWhole } = readBulletins(file, service);
    if (!isWhole)
      this.logger.warn(`Avalanche bulletin ${service.id} ${day}: not readable`);
    return { value: bulletins, failed: !isWhole };
  }

  private async loadBorders({ id }: AvalancheService) {
    const { features } = bordersSchema.parse(await this.load(regionsUrl(id)));
    return {
      value: features.map(({ properties, geometry }): Region => {
        const rings = (
          geometry.type === 'Polygon'
            ? geometry.coordinates
            : geometry.coordinates.flat()
        ).map((points) =>
          simplifyRing(points.map(([x, y]): [number, number] => [x, y])),
        );
        const points = rings.flat();
        const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
        return {
          id: properties.id,
          from: properties.start_date ?? null,
          to: properties.end_date ?? null,
          bbox: [
            Math.min(...xs),
            Math.min(...ys),
            Math.max(...xs),
            Math.max(...ys),
          ],
          rings,
        };
      }),
    };
  }
}

const overlaps = (a: MapBounds, b: MapBounds) =>
  a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
