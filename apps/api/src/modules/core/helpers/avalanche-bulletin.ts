import { z } from 'zod';

import { AvalancheBulletinDto } from '@openathlete/shared';

const REPORT = 'https://static.avalanche.report';

/** A warning service whose bulletins can be asked for */
export interface AvalancheService {
  /** What its regions' ids begin with */
  id: string;
  name: string;
  website: string;
  license: string | null;
  /**
   * Where its files lie in German (CAAML v6, the standard of the warning
   * services). Null: only in lawinen.report's collection, in English.
   */
  host: string | null;
}

/**
 * Those the map packages reach. The source is lawinen.report, which also
 * collects the bulletins of its neighbours. That collection is in English, so
 * the three services that publish the same files in German themselves are asked
 * first; the collection stands in when they do not answer.
 *
 * lawinen.report's own are under CC BY 4.0
 * (https://avalanche.report/more/open-data); the others name no licence there,
 * so their bulletins are for the athlete's own use, as on the services' pages.
 */
export const AVALANCHE_SERVICES: AvalancheService[] = [
  {
    id: 'AT-07',
    name: 'Lawinenwarndienst des Landes Tirol',
    website: 'https://lawinen.report',
    license: 'CC BY 4.0',
    host: REPORT,
  },
  {
    id: 'IT-32-BZ',
    name: 'Lawinenwarndienst der Autonomen Provinz Bozen',
    website: 'https://lawinen.report',
    license: 'CC BY 4.0',
    host: REPORT,
  },
  {
    id: 'IT-32-TN',
    name: 'Lawinenwarndienst der Autonomen Provinz Trient',
    website: 'https://lawinen.report',
    license: 'CC BY 4.0',
    host: REPORT,
  },
  {
    id: 'AT-02',
    name: 'Lawinenwarndienst Kärnten',
    website: 'https://lawinen.report',
    license: 'CC BY 4.0',
    host: REPORT,
  },
  {
    id: 'DE-BY',
    name: 'Lawinenwarndienst Bayern',
    website: 'https://lawinenwarndienst.bayern.de',
    license: null,
    host: 'https://static.de-by.lawinen-warnung.eu',
  },
  {
    id: 'AT-05',
    name: 'Lawinenwarndienst Salzburg',
    website: 'https://lawine.salzburg.at',
    license: null,
    host: 'https://static.at-05.lawinen-warnung.eu',
  },
  {
    id: 'AT-08',
    name: 'Lawinenwarndienst Vorarlberg',
    website: 'https://warnung.vorarlberg.at',
    license: null,
    host: 'https://static.at-08.lawinen-warnung.eu',
  },
  {
    id: 'CH',
    name: 'WSL-Institut für Schnee- und Lawinenforschung SLF',
    website: 'https://whiterisk.ch',
    license: null,
    host: null,
  },
  {
    id: 'IT-25',
    name: 'AINEVA Lombardia',
    website: 'https://bollettini.aineva.it',
    license: null,
    host: null,
  },
  {
    id: 'IT-34',
    name: 'AINEVA Veneto',
    website: 'https://bollettini.aineva.it',
    license: null,
    host: null,
  },
  {
    id: 'IT-36',
    name: 'AINEVA Friuli Venezia Giulia',
    website: 'https://bollettini.aineva.it',
    license: null,
    host: null,
  },
];

/** Where a day's file of a service lies, the best place first */
export const bulletinUrls = (
  { id, host }: AvalancheService,
  day: string,
  lang: string,
) => [
  ...(host
    ? [`${host}/bulletins/${day}/${day}_${id}_${lang}_CAAMLv6.json`]
    : []),
  `${REPORT}/eaws_bulletins/${day}/${day}-${id}.json`,
];

const LEVELS: Record<string, number> = {
  low: 1,
  moderate: 2,
  considerable: 3,
  high: 4,
  very_high: 5,
};

const time = z.string().refine((value) => !Number.isNaN(Date.parse(value)));
const elevation = z
  .object({
    lowerBound: z.string().optional(),
    upperBound: z.string().optional(),
  })
  .nullish();
const comment = z
  .object({ highlights: z.string().nullish(), comment: z.string().nullish() })
  .nullish();

const caamlSchema = z.object({
  bulletinID: z.string(),
  publicationTime: time,
  validTime: z.object({ startTime: time, endTime: time }),
  regions: z.array(z.object({ regionID: z.string(), name: z.string() })).min(1),
  dangerRatings: z
    .array(
      z.object({
        mainValue: z.string(),
        elevation,
        validTimePeriod: z.string().default('all_day'),
      }),
    )
    // Without one, "no danger" and "not known" would look the same
    .min(1),
  avalancheProblems: z
    .array(
      z.object({
        problemType: z.string(),
        aspects: z.array(z.string()).default([]),
        elevation,
        validTimePeriod: z.string().default('all_day'),
        comment: z.string().nullish(),
      }),
    )
    .default([]),
  avalancheActivity: comment,
  snowpackStructure: comment,
  tendency: z
    .array(
      z.object({
        highlights: z.string().nullish(),
        comment: z.string().nullish(),
      }),
    )
    .nullish(),
});

export interface ParsedBulletin extends AvalancheBulletinDto {
  regionNames: Map<string, string>;
}

/**
 * The bulletins of a service's file. One that is not whole is left out: half a
 * bulletin on the map would hide a danger.
 */
export function readBulletins(
  file: unknown,
  { name, website, license }: AvalancheService,
): { bulletins: ParsedBulletin[]; isWhole: boolean } {
  const list = z.object({ bulletins: z.array(z.unknown()) }).safeParse(file);
  if (!list.success) return { bulletins: [], isWhole: false };
  const read = list.data.bulletins.map((entry) => caamlSchema.safeParse(entry));
  return {
    isWhole: read.every(({ success }) => success),
    bulletins: read.flatMap(({ data }) =>
      data
        ? [
            {
              id: data.bulletinID,
              regionIds: data.regions.map(({ regionID }) => regionID),
              regionNames: new Map(
                data.regions.map((region) => [region.regionID, region.name]),
              ),
              publishedAt: iso(data.publicationTime),
              validFrom: iso(data.validTime.startTime),
              validTo: end(data.validTime.endTime),
              source: { name, website, license },
              dangerRatings: data.dangerRatings.map((rating) => ({
                level: LEVELS[rating.mainValue] ?? 0,
                period: rating.validTimePeriod,
                ...bounds(rating.elevation),
              })),
              problems: data.avalancheProblems.map((problem) => ({
                kind: problem.problemType,
                aspects: problem.aspects,
                period: problem.validTimePeriod,
                ...bounds(problem.elevation),
              })),
              highlights: plain(data.avalancheActivity?.highlights),
              activity:
                plain(data.avalancheActivity?.comment) ||
                // The SLF writes it to each problem, often the same to all
                [
                  ...new Set(
                    data.avalancheProblems.map(({ comment }) => plain(comment)),
                  ),
                ]
                  .filter(Boolean)
                  .join('\n\n'),
              snowpack: plain(data.snowpackStructure?.comment),
              tendency: (data.tendency ?? [])
                .flatMap(({ highlights, comment }) => [highlights, comment])
                .map(plain)
                .filter(Boolean)
                .join('\n'),
            },
          ]
        : [],
    ),
  };
}

const iso = (value: string) => new Date(value).toISOString();

const alpineTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * Italy's end at midnight, which is already the next day: the watch counts a
 * bulletin's age in days, and it would pass as a day younger than it is.
 */
const end = (value: string) => {
  const date = new Date(value);
  const isMidnight = alpineTime.format(date) === '00:00';
  return new Date(date.getTime() - (isMidnight ? 1000 : 0)).toISOString();
};

const bounds = (value: z.infer<typeof elevation>) => ({
  lower: value?.lowerBound ?? null,
  upper: value?.upperBound ?? null,
});

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** The text without its markup: paragraphs stay, the words are not touched */
export function plain(text: string | null | undefined): string {
  return (text ?? '')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(\w+);/g, (match, name: string) => ENTITIES[name] ?? match)
    .replace(/[^\S\n]*\n[^\S\n]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
