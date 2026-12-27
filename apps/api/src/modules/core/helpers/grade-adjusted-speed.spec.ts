import { gradeAdjustedSpeed } from './grade-adjusted-speed';

describe('gradeAdjustedSpeed', () => {
  it('leaves a flat speed unchanged', () => {
    expect(gradeAdjustedSpeed(3, 0)).toBeCloseTo(3, 5);
  });

  it('is faster than the speed uphill, slower on a gentle descent', () => {
    expect(gradeAdjustedSpeed(3, 0.1)).toBeCloseTo(4.65, 5);
    expect(gradeAdjustedSpeed(3, -0.1)).toBeLessThan(3);
  });

  it('does not make a walk of a fast descent', () => {
    // 4:03 /km at -13%: 7:31 with Minetti's curve, 4:22 with Strava's
    const pace = 1000 / gradeAdjustedSpeed(1000 / 243, -0.13);
    expect(pace).toBeGreaterThan(255);
    expect(pace).toBeLessThan(275);
  });

  it('never adds effort to a steep descent, nor halves it', () => {
    expect(gradeAdjustedSpeed(3, -0.25)).toBeCloseTo(3, 5);
  });

  it('gives a steep climb the effort of the running power', () => {
    // 13:38 /km at 24%: 4:46 with Minetti's curve, about 6:00 by the power
    const pace = 1000 / gradeAdjustedSpeed(1000 / 818, 0.24);
    expect(pace).toBeGreaterThan(335);
    expect(pace).toBeLessThan(365);
  });

  it('changes smoothly from one slope to the next', () => {
    for (let percent = -35; percent < 35; percent++) {
      const step =
        gradeAdjustedSpeed(1, (percent + 1) / 100) -
        gradeAdjustedSpeed(1, percent / 100);
      expect(Math.abs(step)).toBeLessThan(0.2);
    }
  });

  it('caps the grade', () => {
    expect(gradeAdjustedSpeed(3, 2)).toBe(gradeAdjustedSpeed(3, 0.3));
    expect(gradeAdjustedSpeed(3, -2)).toBe(gradeAdjustedSpeed(3, -0.3));
  });
});
