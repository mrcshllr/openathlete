import {
  type AvalancheBulletinDto,
  type AvalancheBulletinListDto,
  RegionShape,
} from '@openathlete/shared';

// The rules and the look of the watch (AvalancheBulletin.swift): what one of
// them shows, the other one shows too

/** The day before yesterday: what is older never lies over the map */
export const OLDEST_DAYS = 2;

/** What a region's bulletins are good for at a time */
export type AvalancheState =
  | { kind: 'valid'; bulletin: AvalancheBulletinDto }
  /** Over: the days since the one it was for */
  | { kind: 'old'; bulletin: AvalancheBulletinDto; days: number }
  /** None that may be drawn */
  | { kind: 'none' };

/** A region's bulletins, the newest first */
export const bulletinsOf = (
  bulletins: AvalancheBulletinDto[],
  regionId: string,
) =>
  bulletins
    .filter(({ regionIds }) => regionIds.includes(regionId))
    .sort(
      (a, b) =>
        Date.parse(b.validTo) - Date.parse(a.validTo) ||
        Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
    );

/** Counted by the calendar, whatever the clocks do in between */
const dayNumber = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;

export const isValidAt = (bulletin: AvalancheBulletinDto, now: Date) =>
  Date.parse(bulletin.validFrom) <= now.getTime() &&
  now.getTime() < Date.parse(bulletin.validTo);

/**
 * The valid one always goes first. Only without one the last that was, if it
 * is not too old.
 */
export function avalancheState(
  bulletins: AvalancheBulletinDto[],
  regionId: string,
  now: Date,
): AvalancheState {
  const all = bulletinsOf(bulletins, regionId);
  const [valid] = all
    .filter((bulletin) => isValidAt(bulletin, now))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  if (valid) return { kind: 'valid', bulletin: valid };
  const last = all.find(
    ({ validFrom, validTo }) =>
      Date.parse(validFrom) < Date.parse(validTo) &&
      Date.parse(validTo) <= now.getTime(),
  );
  if (!last) return { kind: 'none' };
  const days = dayNumber(now) - dayNumber(new Date(last.validTo));
  return days <= OLDEST_DAYS
    ? { kind: 'old', bulletin: last, days }
    : { kind: 'none' };
}

/** The highest of the day */
export const levelOf = ({ dangerRatings }: AvalancheBulletinDto) =>
  Math.max(0, ...dangerRatings.map(({ level }) => level));

export const ASPECTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** Where a problem of a bulletin lies */
export interface Danger {
  lower: number;
  upper: number;
  /** Of ASPECTS */
  sectors: boolean[];
}

/** Null for the lack of a problem */
export function dangerOf({
  kind,
  aspects,
  lower,
  upper,
}: AvalancheBulletinDto['problems'][number]): Danger | null {
  const sectors = ASPECTS.map((aspect) => aspects.includes(aspect));
  const isNamed = sectors.includes(true);
  if (kind === 'no_distinct_avalanche_problem' && !isNamed) return null;
  // The tree line lies between 1600 and 2200 m in the eastern Alps. The end
  // that warns of more is taken; what is not understood holds everywhere.
  const metres = (value: string | null, treeline: number, none: number) => {
    const number =
      value === 'treeline' ? treeline : value === null ? NaN : Number(value);
    return Number.isFinite(number) ? number : none;
  };
  return {
    lower: metres(lower, 1600, -Infinity),
    upper: metres(upper, 2200, Infinity),
    sectors: isNamed ? sectors : ASPECTS.map(() => true),
  };
}

/** A region with a bulletin that may be drawn */
export interface AvalanchePart {
  shape: RegionShape;
  isOld: boolean;
  dangers: Danger[];
}

export interface AvalancheSlopes {
  parts: AvalanchePart[];
  /** The same for the same slopes: they need not be drawn again */
  signature: string;
}

export interface RegionReport {
  id: string;
  name: string;
  shape: RegionShape;
  state: AvalancheState;
}

export const regionReports = (
  { regions, bulletins }: AvalancheBulletinListDto,
  now: Date,
): RegionReport[] =>
  regions.map(({ id, name, rings }) => ({
    id,
    name,
    shape: new RegionShape(rings),
    state: avalancheState(bulletins, id, now),
  }));

export function avalancheSlopes(reports: RegionReport[]): AvalancheSlopes {
  const drawn = reports.flatMap(({ id, shape, state }) =>
    state.kind === 'none' ? [] : [{ id, shape, state }],
  );
  return {
    parts: drawn.map(({ shape, state }) => ({
      shape,
      isOld: state.kind === 'old',
      dangers: state.bulletin.problems.flatMap(
        (problem) => dangerOf(problem) ?? [],
      ),
    })),
    signature: JSON.stringify(
      drawn.map(({ id, state: { kind, bulletin } }) => [
        id,
        kind,
        bulletin.id,
        bulletin.publishedAt,
      ]),
    ),
  };
}
