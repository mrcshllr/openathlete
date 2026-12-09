import { describe, expect, it } from 'vitest';

import {
  CourseProfile,
  courseStretches,
  modelSpeedRatio,
  planRace,
  runningCost,
  speedOnSlope,
} from './race-plan';

/** A course of legs given as [metres, slope], sampled every 10 m */
function course(...legs: [number, number][]): CourseProfile {
  const distance = [0];
  const altitude = [1000];
  for (const [metres, slope] of legs) {
    for (let done = 10; done <= metres; done += 10) {
      distance.push(distance[distance.length - 1] + 10);
      altitude.push(altitude[altitude.length - 1] + 10 * slope);
    }
  }
  return { distance, altitude };
}

describe('runningCost', () => {
  it('gives the cost Minetti measured on the flat and on slopes', () => {
    expect(runningCost(0)).toBeCloseTo(3.6, 5);
    // The fit within what was measured: 18.93 ± 1.74 J/(kg·m) at +0.45,
    // 1.73 ± 0.36 at -0.20
    expect(Math.abs(runningCost(0.45) - 18.93)).toBeLessThan(1.74);
    expect(Math.abs(runningCost(-0.2) - 1.73)).toBeLessThan(0.36);
  });

  it('holds its last value beyond the slopes measured', () => {
    expect(runningCost(0.8)).toBe(runningCost(0.45));
  });
});

describe('modelSpeedRatio', () => {
  it('slows a climb and caps the gain of a descent', () => {
    expect(modelSpeedRatio(0)).toBe(1);
    expect(modelSpeedRatio(0.1)).toBeCloseTo(3.6 / runningCost(0.1), 5);
    expect(modelSpeedRatio(0.1)).toBeLessThan(0.7);
    // The cost halves at -0.2, which no trail runner turns into twice the speed
    expect(modelSpeedRatio(-0.2)).toBe(1.25);
  });
});

describe('courseStretches', () => {
  it('reads the slope over about 50 m, the last metres apart', () => {
    const stretches = courseStretches(course([100, 0.1], [70, -0.2]));
    expect(stretches.map(({ from, to }) => [from, to])).toEqual([
      [0, 50],
      [50, 100],
      [100, 150],
      [150, 170],
    ]);
    expect(stretches[0].grade).toBeCloseTo(0.1, 5);
    expect(stretches[3].grade).toBeCloseTo(-0.2, 5);
  });
});

describe('speedOnSlope', () => {
  it('joins the slopes the athlete has run in a straight line', () => {
    const speed = speedOnSlope(
      [
        { grade: 0, speed: 3 },
        { grade: 10, speed: 2 },
      ],
      3,
    );
    expect(speed(0.05)).toBeCloseTo(2.5, 5);
    expect(speed(0.1)).toBeCloseTo(2, 5);
  });

  it('follows the model beyond the steepest slope run', () => {
    const speed = speedOnSlope(
      [
        { grade: 0, speed: 3 },
        { grade: 10, speed: 2 },
      ],
      3,
    );
    expect(speed(0.2)).toBeCloseTo(
      (2 * modelSpeedRatio(0.2)) / modelSpeedRatio(0.1),
      5,
    );
    expect(speed(0.2)).toBeLessThan(2);
  });

  it('is the model scaled to the flat without a slope of the athlete', () => {
    const speed = speedOnSlope([], 3);
    expect(speed(0)).toBe(3);
    expect(speed(0.1)).toBeCloseTo(3 * modelSpeedRatio(0.1), 5);
  });
});

describe('planRace', () => {
  const flat = course([10_000, 0]);
  const steady = () => 2.5;

  it('estimates a course from the speeds, at an even pace', () => {
    const plan = planRace({ profile: flat, waypoints: [], speed: steady });
    expect(plan).toMatchObject({
      basis: 'estimate',
      movingSeconds: 4000,
      totalSeconds: 4000,
    });
    expect(plan!.legs).toEqual([
      {
        name: '',
        distance: 10_000,
        climb: 0,
        descent: 0,
        movingSeconds: 4000,
        arrival: 4000,
        departure: 4000,
        cutoffMargin: null,
      },
    ]);
  });

  it('meets a target time, stops included', () => {
    const plan = planRace({
      profile: flat,
      waypoints: [{ name: 'Aid', distance: 5000, stopSeconds: 300 }],
      speed: steady,
      targetSeconds: 3900,
    })!;
    expect(plan.basis).toBe('target');
    expect(plan.totalSeconds).toBe(3900);
    expect(plan.movingSeconds).toBe(3600);
    expect(
      plan.legs.map(({ arrival, departure }) => [arrival, departure]),
    ).toEqual([
      [1800, 2100],
      [3900, 3900],
    ]);
  });

  it('runs the second half slower by the fade, within the same target', () => {
    const plan = planRace({
      profile: flat,
      waypoints: [{ name: 'Half', distance: 5000 }],
      speed: steady,
      fade: 0.2,
      targetSeconds: 4000,
    })!;
    expect(plan.totalSeconds).toBe(4000);
    // Half the distance comes well before half the time
    expect(plan.legs[0].arrival).toBeLessThan(1900);
    expect(plan.legs[0].arrival).toBeGreaterThan(1700);
  });

  it('is slower on an estimate with a fade than without', () => {
    const even = planRace({ profile: flat, waypoints: [], speed: steady })!;
    const fading = planRace({
      profile: flat,
      waypoints: [],
      speed: steady,
      fade: 0.2,
    })!;
    expect(fading.movingSeconds).toBeGreaterThan(even.movingSeconds);
  });

  it('gives each leg its climb, its descent and the margin on its cut-off', () => {
    const plan = planRace({
      profile: course([2000, 0.1], [2000, -0.1]),
      // The waypoint sits in the middle of a stretch
      waypoints: [
        { name: 'Top', distance: 2020, stopSeconds: 60, cutoffSeconds: 2000 },
      ],
      speed: (slope) => (slope > 0 ? 1.25 : 2.5),
    })!;
    const [top, finish] = plan.legs;
    expect(top.climb).toBe(200);
    expect(top.descent).toBe(2);
    expect(finish.climb).toBe(0);
    expect(finish.descent).toBe(198);
    // 2000 m at 1.25 m/s, then 20 m down at 2.5 m/s
    expect(top.arrival).toBe(1608);
    expect(top.cutoffMargin).toBe(2000 - 1608 - 60);
    expect(finish.arrival).toBe(1608 + 60 + 792);
  });

  it('leaves out a waypoint off the course, and sorts the others', () => {
    const plan = planRace({
      profile: flat,
      waypoints: [
        { name: 'Late', distance: 8000 },
        { name: 'Beyond', distance: 12_000 },
        { name: 'Early', distance: 2000 },
      ],
      speed: steady,
    })!;
    expect(plan.legs.map(({ name }) => name)).toEqual(['Early', 'Late', '']);
  });

  it('has no plan without a course, or for a target the stops exceed', () => {
    expect(
      planRace({
        profile: { distance: [], altitude: [] },
        waypoints: [],
        speed: steady,
      }),
    ).toBeNull();
    expect(
      planRace({
        profile: flat,
        waypoints: [{ name: 'Nap', distance: 5000, stopSeconds: 4000 }],
        speed: steady,
        targetSeconds: 3600,
      }),
    ).toBeNull();
  });

  it('slows the stretches the conditions weigh on', () => {
    // 5 km flat at 1000 m, then 5 km flat after a short climb to 2000 m
    const profile = course([5000, 0], [1000, 1], [5000, 0]);
    const even = planRace({ profile, waypoints: [], speed: () => 3 })!;
    const high = planRace({
      profile,
      waypoints: [{ name: 'Top', distance: 6000 }],
      speed: () => 3,
      conditions: (altitude) => (altitude > 1900 ? 0.9 : 1),
    })!;
    // The 5 km up high take a ninth longer, the rest as before
    expect(high.movingSeconds - even.movingSeconds).toBeCloseTo(
      5000 / 2.7 - 5000 / 3,
      -1,
    );
  });

  it('spreads a target time by the conditions too', () => {
    const profile = course([5000, 0], [1000, 1], [5000, 0]);
    const input = {
      profile,
      waypoints: [{ name: 'Top', distance: 6000 }],
      speed: () => 3,
      targetSeconds: 4000,
    };
    const even = planRace(input)!;
    const plan = planRace({
      ...input,
      conditions: (altitude) => (altitude > 1900 ? 0.9 : 1),
    })!;
    expect(plan.totalSeconds).toBe(4000);
    // The same time in all: more of it up high, less of it before
    expect(plan.legs[1].movingSeconds).toBeGreaterThan(
      even.legs[1].movingSeconds,
    );
    expect(plan.legs[0].movingSeconds).toBeLessThan(even.legs[0].movingSeconds);
  });
});
