import { gradeAdjustedSpeed, runningEnergyCost } from './grade-adjusted-speed';

describe('runningEnergyCost', () => {
  it('follows the published curve', () => {
    expect(runningEnergyCost(0)).toBeCloseTo(3.6, 5);
    expect(runningEnergyCost(0.1)).toBeCloseTo(5.97, 2);
    expect(runningEnergyCost(-0.2)).toBeCloseTo(1.8, 1);
  });
});

describe('gradeAdjustedSpeed', () => {
  it('leaves a flat speed unchanged', () => {
    expect(gradeAdjustedSpeed(3, 0)).toBeCloseTo(3, 5);
  });

  it('is faster than the speed uphill, slower on a gentle descent', () => {
    expect(gradeAdjustedSpeed(3, 0.1)).toBeGreaterThan(4.9);
    expect(gradeAdjustedSpeed(3, -0.1)).toBeLessThan(3);
  });

  it('does not make a walk of a fast descent', () => {
    // 4:03 /km at -13%: 7:31 with Minetti's curve, 5:12 by the running power
    const pace = 1000 / gradeAdjustedSpeed(1000 / 243, -0.13);
    expect(pace).toBeGreaterThan(300);
    expect(pace).toBeLessThan(325);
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
