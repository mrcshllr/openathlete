import { describe, expect, it } from 'vitest';

import { fuelingSummary } from './fueling-data';

const outing = (
  carbsPerHour: number | null,
  stomachTrouble: boolean | null,
) => ({
  eventId: 1,
  name: 'long',
  date: '2026-03-10',
  movingTime: 7200,
  carbsPerHour,
  stomachTrouble,
});

describe('fuelingSummary', () => {
  it('reads the median intake and counts the stomach trouble', () => {
    expect(
      fuelingSummary({
        long: 6,
        outings: [
          outing(60, false),
          outing(90, true),
          outing(null, true),
          outing(75, null),
          outing(80, false),
        ],
      }),
    ).toEqual({ noted: 5, median: 78, troubled: 2 });
  });

  it('has no median when only the stomach was noted', () => {
    expect(fuelingSummary({ long: 2, outings: [outing(null, true)] })).toEqual({
      noted: 1,
      median: null,
      troubled: 1,
    });
  });
});
