import { describe, expect, it } from 'vitest';

import { PlanLeg } from './race-plan';
import { ReviewStream, raceReview } from './race-review';

/** A recording at 1 Hz from legs of [seconds, speed m/s, slope] */
function recording(...legs: [number, number, number][]): ReviewStream {
  const stream = { time: [0], distance: [0], altitude: [1000] };
  for (const [seconds, speed, slope] of legs) {
    for (let second = 0; second < seconds; second++) {
      stream.time.push(stream.time.length);
      stream.distance.push(stream.distance[stream.distance.length - 1] + speed);
      stream.altitude.push(
        stream.altitude[stream.altitude.length - 1] + speed * slope,
      );
    }
  }
  return stream;
}

const leg = (name: string, distance: number, arrival: number): PlanLeg => ({
  name,
  distance,
  climb: 0,
  descent: 0,
  movingSeconds: 0,
  arrival,
  departure: arrival,
  cutoffMargin: null,
});

describe('raceReview', () => {
  it('reads the pace of each third and how much it faded', () => {
    const review = raceReview(
      recording([1200, 3, 0], [1200, 2.7, 0], [1200, 2.4, 0]),
    )!;
    expect(review.thirds.map(({ speed }) => speed)).toEqual([
      expect.closeTo(3, 1),
      expect.closeTo(2.7, 1),
      expect.closeTo(2.4, 1),
    ]);
    expect(review.fade).toBeCloseTo(-20, 0);
    expect(review.legs).toBeNull();
  });

  it('tells climbs, flat and descents apart in each third', () => {
    const third: [number, number, number][] = [
      [400, 1.5, 0.12],
      [400, 3, 0],
      [400, 3.5, -0.12],
    ];
    const [first] = raceReview(recording(...third, ...third, ...third))!.thirds;
    expect(first.up).toBeCloseTo(1.5, 1);
    expect(first.flat).toBeCloseTo(3, 1);
    expect(first.down).toBeCloseTo(3.5, 1);
  });

  it('leaves out a kind of ground met for under a minute', () => {
    const review = raceReview(
      recording([30, 1.5, 0.12], [1170, 3, 0], [2400, 3, 0]),
    )!;
    expect(review.thirds[0].up).toBeNull();
    expect(review.thirds[0].flat).toBeCloseTo(3, 1);
  });

  it('reads the grade-adjusted speed when the recording has it', () => {
    const stream = recording([1800, 1.5, 0.12], [1800, 1.5, 0.12]);
    const review = raceReview({
      ...stream,
      gap: stream.time.map((_, index) => (index < 1800 ? 3 : 2.7)),
    })!;
    expect(review.thirds[0].speed).toBeCloseTo(3, 1);
    expect(review.thirds[2].speed).toBeCloseTo(2.7, 1);
    expect(review.fade).toBeCloseTo(-10, 0);
  });

  it('does not count a stop as time in motion', () => {
    const review = raceReview(
      recording([1200, 3, 0], [600, 0, 0], [1200, 3, 0], [1200, 3, 0]),
    )!;
    expect(
      review.thirds.every(({ speed }) => Math.abs(speed! - 3) < 0.05),
    ).toBe(true);
  });

  it('sets each waypoint against the plan, on the share of the way', () => {
    // 10 800 m in an hour, on a course measured as 10 000 m
    const review = raceReview(recording([3600, 3, 0]), {
      courseDistance: 10_000,
      legs: [leg('Half', 5000, 1700), leg('', 10_000, 3700)],
    })!;
    expect(review.legs).toEqual([
      { name: 'Half', distance: 5000, planned: 1700, actual: 1800, delta: 100 },
      { name: '', distance: 10_000, planned: 3700, actual: 3600, delta: -100 },
    ]);
  });

  it('compares nothing with the plan of another route', () => {
    const review = raceReview(recording([3600, 3, 0]), {
      courseDistance: 20_000,
      legs: [leg('', 20_000, 7200)],
    })!;
    expect(review.legs).toBeNull();
  });

  it('has nothing to say of a few minutes', () => {
    expect(raceReview(recording([120, 3, 0]))).toBeNull();
    expect(raceReview({ time: [], distance: [] })).toBeNull();
  });
});
