/**
 * What an athlete ate on a long outing, as they note it afterwards: grams of
 * carbohydrate an hour, and whether the stomach gave trouble. A log to see
 * whether race fueling is practised in training, with no target and no
 * verdict.
 *
 * Background, not a rule: in a mountain marathon, 20 elite men who had
 * trained their gut showed less muscle damage the day after with 120 g/h
 * than with 60 or 90 g/h (Viribay et al. 2020,
 * https://doi.org/10.3390/nu12051367). That says nothing of what suits
 * another runner.
 */

/** From this time in motion an outing asks for the note. Our own line */
export const FUELING_MIN_SECONDS = 90 * 60;

/** A typing slip beyond this, not an intake */
export const MAX_CARBS_PER_HOUR = 200;
