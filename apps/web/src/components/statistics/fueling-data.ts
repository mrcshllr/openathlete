import { StatisticsFuelingDto } from '@openathlete/shared';

/** The notes of the long outings in three figures */
export function fuelingSummary({ outings }: StatisticsFuelingDto): {
  /** Outings with a note */
  noted: number;
  /** Median intake in grams an hour, null without an intake noted */
  median: number | null;
  /** Outings with stomach trouble */
  troubled: number;
} {
  const intakes = outings
    .map(({ carbsPerHour }) => carbsPerHour)
    .filter((value): value is number => value !== null)
    .sort((a, b) => a - b);
  const middle = intakes.length >> 1;
  return {
    noted: outings.length,
    median: !intakes.length
      ? null
      : intakes.length % 2
        ? intakes[middle]
        : Math.round((intakes[middle - 1] + intakes[middle]) / 2),
    troubled: outings.filter(({ stomachTrouble }) => stomachTrouble).length,
  };
}
