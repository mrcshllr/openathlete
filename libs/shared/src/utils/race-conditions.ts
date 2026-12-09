/**
 * Heat and altitude in a race plan: how much slower than in training the
 * race is run where it is warmer or higher.
 *
 * The two penalties are the ones the normalised speed of an activity
 * already uses (normalization.processor.ts), so a plan and the review of
 * the race read the conditions alike:
 *   - temperature: half a percent of speed per degree away from 12 °C, at
 *     most 15 %;
 *   - altitude: one percent per 200 m above 300 m, at most 12 %.
 *
 * What studies say of them:
 *   - marathon times slow progressively as the day warms from 5 to 25 °C
 *     (wet bulb globe temperature), more so for slower runners (Ely et al.
 *     2007); by how much per degree is the app's figure, not theirs;
 *   - maximal oxygen uptake of endurance athletes falls in a straight line
 *     from 300 m up, by 6.3 % per 1000 m (4.6 to 7.5 %) on arriving at
 *     altitude (Wehrlin & Hallén 2006). The app's 5 % per 1000 m lies
 *     within it; that speed over hours falls as uptake does is assumed.
 *
 * Ours: the athlete's speeds come from training, which had its own heat and
 * altitude. A plan counts the difference only: the share of time the
 * outings behind the speeds lost to each is taken off first. And the
 * temperature given for the start falls by 6.5 °C per 1000 m climbed, the
 * lapse rate of the standard atmosphere.
 *
 * Sources:
 *   Ely MR, Cheuvront SN, Roberts WO, Montain SJ. Impact of weather on
 *   marathon-running performance. Med Sci Sports Exerc 2007;39(3):487-493.
 *   Wehrlin JP, Hallén J. Linear decrease in VO2max and performance with
 *   increasing altitude in endurance athletes. Eur J Appl Physiol
 *   2006;96(4):404-412. https://doi.org/10.1007/s00421-005-0081-9
 */

const NEUTRAL_TEMPERATURE_C = 12;
const TEMPERATURE_PER_DEGREE = 0.005;
const MAX_TEMPERATURE_PENALTY = 0.15;
const ALTITUDE_FREE_M = 300;
const ALTITUDE_PER_METRE = 0.01 / 200;
const MAX_ALTITUDE_PENALTY = 0.12;
/** Degrees lost per metre climbed in the standard atmosphere */
const LAPSE_RATE = 0.0065;

/** Share of speed lost at a temperature, in °C */
export function temperaturePenalty(celsius: number): number {
  if (!Number.isFinite(celsius)) return 0;
  return Math.min(
    MAX_TEMPERATURE_PENALTY,
    Math.abs(celsius - NEUTRAL_TEMPERATURE_C) * TEMPERATURE_PER_DEGREE,
  );
}

/** Share of speed lost at an altitude, in metres above sea level */
export function altitudePenalty(metres: number): number {
  if (!Number.isFinite(metres)) return 0;
  return Math.min(
    MAX_ALTITUDE_PENALTY,
    Math.max(0, metres - ALTITUDE_FREE_M) * ALTITUDE_PER_METRE,
  );
}

export interface TrainingConditions {
  /** Share of the time in motion training lost to temperature and altitude */
  temperature: number;
  altitude: number;
}

/** The penalty that loses this share of the time: 1 + p = 1 / (1 - share) */
const penaltyOf = (share: number) => {
  const lost = Math.min(0.5, Math.max(0, share));
  return lost / (1 - lost);
};

/**
 * The factor on the athlete's speed at an altitude of the course. Heat
 * counts once a temperature at the start is given, altitude once the
 * conditions of training are known: without them, a runner of the mountains
 * would be slowed for the height they train at.
 */
export function raceConditions({
  temperature,
  startAltitude,
  training,
}: {
  /** Expected at the start, in °C; null to leave heat out */
  temperature: number | null;
  startAltitude: number;
  training: TrainingConditions | null;
}): (altitude: number) => number {
  const trainedHeat = 1 + penaltyOf(training?.temperature ?? 0);
  const trainedHeight = 1 + penaltyOf(training?.altitude ?? 0);
  return (altitude) => {
    const heat =
      temperature === null
        ? 1
        : trainedHeat /
          (1 +
            temperaturePenalty(
              temperature - (altitude - startAltitude) * LAPSE_RATE,
            ));
    const height = training
      ? trainedHeight / (1 + altitudePenalty(altitude))
      : 1;
    return heat * height;
  };
}
