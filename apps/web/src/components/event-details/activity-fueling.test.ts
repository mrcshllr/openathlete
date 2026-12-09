import { describe, expect, it } from 'vitest';

import { fuelingNote } from './activity-fueling';

describe('fuelingNote', () => {
  it('notes nothing when nothing was entered', () => {
    expect(fuelingNote({ stomachTrouble: false })).toEqual({
      carbsPerHour: null,
      stomachTrouble: null,
    });
  });

  it('reads an unticked box next to an intake as a stomach that held', () => {
    expect(fuelingNote({ carbsPerHour: 70, stomachTrouble: false })).toEqual({
      carbsPerHour: 70,
      stomachTrouble: false,
    });
  });

  it('keeps stomach trouble noted without an intake', () => {
    expect(fuelingNote({ stomachTrouble: true })).toEqual({
      carbsPerHour: null,
      stomachTrouble: true,
    });
  });
});
