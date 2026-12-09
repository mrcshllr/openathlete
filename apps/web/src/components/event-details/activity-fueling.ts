/**
 * What is saved of the fueling fields of an activity: an unticked box means
 * "no trouble" only next to an intake, else nothing was noted.
 */
export function fuelingNote({
  carbsPerHour,
  stomachTrouble,
}: {
  carbsPerHour?: number | null;
  stomachTrouble?: boolean;
}): { carbsPerHour: number | null; stomachTrouble: boolean | null } {
  const carbs = carbsPerHour ?? null;
  return {
    carbsPerHour: carbs,
    stomachTrouble: stomachTrouble ? true : carbs === null ? null : false,
  };
}
