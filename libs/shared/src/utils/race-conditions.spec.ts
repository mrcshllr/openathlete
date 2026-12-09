import { describe, expect, it } from 'vitest';

import {
  altitudePenalty,
  raceConditions,
  temperaturePenalty,
} from './race-conditions';

describe('temperaturePenalty', () => {
  it('is nothing at 12 °C and half a percent per degree away from it', () => {
    expect(temperaturePenalty(12)).toBe(0);
    expect(temperaturePenalty(22)).toBeCloseTo(0.05);
    expect(temperaturePenalty(2)).toBeCloseTo(0.05);
  });

  it('stops at 15 %', () => {
    expect(temperaturePenalty(45)).toBe(0.15);
  });
});

describe('altitudePenalty', () => {
  it('starts at 300 m and takes 5 % per 1000 m', () => {
    expect(altitudePenalty(300)).toBe(0);
    expect(altitudePenalty(0)).toBe(0);
    expect(altitudePenalty(1300)).toBeCloseTo(0.05);
  });

  it('stops at 12 %', () => {
    expect(altitudePenalty(4000)).toBe(0.12);
  });
});

describe('raceConditions', () => {
  it('changes nothing without a temperature or the conditions of training', () => {
    const factor = raceConditions({
      temperature: null,
      startAltitude: 500,
      training: null,
    });
    expect(factor(500)).toBe(1);
    expect(factor(2500)).toBe(1);
  });

  it('slows a warm race, less so higher up where it is cooler', () => {
    const factor = raceConditions({
      temperature: 27,
      startAltitude: 500,
      training: null,
    });
    expect(factor(500)).toBeCloseTo(1 / 1.075);
    // 2000 m higher: 13 °C cooler, 14 °C
    expect(factor(2500)).toBeCloseTo(1 / 1.01);
  });

  it('counts only what the race has beyond training', () => {
    // Training lost 5 % of its time to altitude: about 1300 m on average
    const training = { temperature: 0, altitude: 0.05 / 1.05 };
    const factor = raceConditions({
      temperature: null,
      startAltitude: 500,
      training,
    });
    expect(factor(1300)).toBeCloseTo(1);
    expect(factor(2300)).toBeLessThan(1);
    // Lower than training: faster than the speeds measured
    expect(factor(300)).toBeCloseTo(1.05);
  });

  it('takes the heat of training off the heat of the race', () => {
    const factor = raceConditions({
      temperature: 22,
      startAltitude: 300,
      training: { temperature: 0.05 / 1.05, altitude: 0 },
    });
    expect(factor(300)).toBeCloseTo(1);
  });
});
