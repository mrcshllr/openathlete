import { SPORT_TYPE } from './sport-type.enum';

/**
 * What a cycle stands for, matching Prisma CycleKind: a training block, or a
 * period the athlete cannot train.
 */
export enum CYCLE_KIND {
  TRAINING = 'TRAINING',
  TRAVEL = 'TRAVEL',
  ILLNESS = 'ILLNESS',
  INJURY = 'INJURY',
  /** Cannot train, without saying why */
  UNAVAILABLE = 'UNAVAILABLE',
  /**
   * A block of training in the heat. Five or more days bring stable
   * adaptations of heart rate and core temperature, about 2.5 % of which is
   * lost for each day without heat (Daanen, Racinais & Périard 2018,
   * https://pmc.ncbi.nlm.nih.gov/articles/PMC5775394); near complete adaptation
   * takes 6 to 10 days in trained athletes (Racinais et al. 2015,
   * https://doi.org/10.1136/bjsports-2015-094915). The block is a mark on
   * the calendar: nothing here judges how adapted the athlete is.
   */
  HEAT = 'HEAT',
}

/** Kinds that mark a period without training, or with some sports only */
export const UNAVAILABLE_CYCLE_KINDS = [
  CYCLE_KIND.TRAVEL,
  CYCLE_KIND.ILLNESS,
  CYCLE_KIND.INJURY,
  CYCLE_KIND.UNAVAILABLE,
] as const;

/** What decides which sports a period leaves possible */
export interface PeriodSports {
  kind: `${CYCLE_KIND}`;
  /** Absent from periods cached before the field existed */
  allowedSports?: readonly `${SPORT_TYPE}`[];
}

/**
 * Whether a sport can still be done during a period. The match is exact:
 * someone who can run on the road may not be able to run trails.
 */
export function periodAllowsSport(
  { kind, allowedSports }: PeriodSports,
  sport: `${SPORT_TYPE}`,
): boolean {
  return (
    kind === CYCLE_KIND.TRAINING || (allowedSports?.includes(sport) ?? false)
  );
}
