/** Grades beyond this are GPS or altitude noise, not terrain */
const MAX_GRADE = 0.3;

/**
 * Effort on a slope against the flat at the same speed, every 5% from -30% to
 * 30%: the running power per speed of a Stryd foot pod on two hilly runs.
 *
 * Minetti's treadmill curve (2002), used before, made a fast descent read like
 * a walk and gave steep climbs a fifth more than the foot pod. The Apple Watch
 * app uses the same figures (`effortFactors` in MetricsEngine.swift): change
 * both together.
 */
const EFFORT_FACTORS = [
  0.89, 0.85, 0.81, 0.78, 0.79, 0.86, 1, 1.2, 1.55, 1.8, 2.1, 2.4, 2.7,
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
