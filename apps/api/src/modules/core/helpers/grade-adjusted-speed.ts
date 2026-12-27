/** Grades beyond this are GPS or altitude noise, not terrain */
const MAX_GRADE = 0.3;

/**
 * Energy cost of running at a grade (fraction, 0.1 for 10%), in J/kg/m.
 *
 * Source: Minetti et al. 2002, doi:10.1152/japplphysiol.01177.2001. Measured
 * on a treadmill between -45% and +45%: it knows nothing of technical terrain.
 */
export function runningEnergyCost(grade: number): number {
  const i = grade;
  return (
    155.4 * i ** 5 -
    30.4 * i ** 4 -
    43.3 * i ** 3 +
    46.3 * i ** 2 +
    19.5 * i +
    3.6
  );
}

/**
 * Effort downhill against the flat at the same speed, every 5% from 0 to -30%.
 *
 * Minetti's curve halves it at -20%, so a fast descent read like a walk. These
 * values are the running power per speed of a Suunto on two hilly runs. The
 * Apple Watch app uses the same (`descentFactors` in MetricsEngine.swift):
 * change both together.
 */
const DESCENT_FACTORS = [1, 0.86, 0.79, 0.78, 0.81, 0.85, 0.89];
const DESCENT_STEP = 0.05;

/** How much more (or less) effort a metre takes at `grade` than on the flat. */
export function effortFactor(grade: number): number {
  if (grade >= 0)
    return runningEnergyCost(Math.min(MAX_GRADE, grade)) / runningEnergyCost(0);
  const position = Math.min(MAX_GRADE, -grade) / DESCENT_STEP;
  const index = Math.min(Math.floor(position), DESCENT_FACTORS.length - 2);
  const from = DESCENT_FACTORS[index];
  return from + (DESCENT_FACTORS[index + 1] - from) * (position - index);
}

/** Flat speed that takes the same effort as `speed` at `grade`. */
export function gradeAdjustedSpeed(speed: number, grade: number): number {
  return speed * effortFactor(grade);
}
