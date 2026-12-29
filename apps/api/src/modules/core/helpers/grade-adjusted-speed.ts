/** Grades beyond this are GPS or altitude noise, not terrain */
const MAX_GRADE = 0.3;

/**
 * Effort on a slope against the flat at the same speed, every 5% from -30% to
 * 30%.
 *
 * Uphill: what makes the average NGP of five runs, from flat to steep, that of
 * a Suunto worn on them, within 5 s/km. The running power of a foot pod, used
 * before, rated a 20% climb a fifth higher.
 *
 * Downhill: Strava's curve, drawn from the heart rates of 6 million runs, 0.88
 * at -9% and 1 at -18%, and no more beyond, where it has little data. The
 * oxygen a descent takes is less, but tells nothing of braking and footing.
 * https://medium.com/strava-engineering/an-improved-gap-model-8b07ae8886c3
 *
 * Minetti's treadmill curve (2002), used before, made a fast descent read like
 * a walk and gave steep climbs a fifth more than the foot pod. The Apple Watch
 * app uses the same figures (`effortFactors` in MetricsEngine.swift): change
 * both together.
 */
const EFFORT_FACTORS = [
  1, 1, 1, 0.96, 0.88, 0.92, 1, 1.19, 1.39, 1.58, 1.77, 1.96, 2.16,
];
const FACTOR_STEP = 0.05;

/** How much more (or less) effort a metre takes at `grade` than on the flat. */
export function effortFactor(grade: number): number {
  const clamped = Math.max(-MAX_GRADE, Math.min(MAX_GRADE, grade));
  const position = (clamped + MAX_GRADE) / FACTOR_STEP;
  const index = Math.min(Math.floor(position), EFFORT_FACTORS.length - 2);
  const from = EFFORT_FACTORS[index];
  return from + (EFFORT_FACTORS[index + 1] - from) * (position - index);
}

/** Flat speed that takes the same effort as `speed` at `grade`. */
export function gradeAdjustedSpeed(speed: number, grade: number): number {
  return speed * effortFactor(grade);
}
