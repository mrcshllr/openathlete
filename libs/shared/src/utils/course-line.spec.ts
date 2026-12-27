import { describe, expect, it } from 'vitest';

import {
  PlannedLinePoint,
  courseAlong,
  metresAlong,
  withAltitudes,
} from './course-line';

/** Points going north, 0.001° of latitude being about 111 m */
const north = (altitudes: (number | null)[]): PlannedLinePoint[] =>
  altitudes.map((altitude, i) => [47 + i * 0.001, 11, altitude]);

describe('withAltitudes', () => {
  it('goes evenly from one known altitude to the next', () => {
    expect(
      withAltitudes(north([1000, null, null, null, 1200]))?.map(
        ({ altitude }) => Math.round(altitude),
      ),
    ).toEqual([1000, 1050, 1100, 1150, 1200]);
  });

  it('keeps the nearest altitude before the first and after the last', () => {
    expect(
      withAltitudes(north([null, 900, 950, null]))?.map(
        ({ altitude }) => altitude,
      ),
    ).toEqual([900, 900, 950, 950]);
  });

  it('knows nothing of a line without any', () => {
    expect(withAltitudes(north([null, null]))).toBeNull();
  });

  it('takes two points on the same place', () => {
    const [first] = north([800]);
    expect(
      withAltitudes([first, [first[0], first[1], null]])?.map(
        ({ altitude }) => altitude,
      ),
    ).toEqual([800, 800]);
  });
});

describe('courseAlong', () => {
  it('samples a line and adds up its climb', () => {
    const line = north(
      Array.from({ length: 21 }, (_, i) => 1000 + 10 * Math.min(i, 20 - i)),
    );
    const course = courseAlong(withAltitudes(line)!)!;
    expect(course.distance).toBeCloseTo(metresAlong(line).at(-1)!, 0);
    expect(course.climb).toBeGreaterThan(85);
    expect(course.climb).toBeLessThanOrEqual(100);
    expect(course.profile.latlng).toHaveLength(course.profile.distance.length);
  });

  it('is no course below 50 m', () => {
    expect(
      courseAlong([
        { at: [47, 11], altitude: 700 },
        { at: [47.0002, 11], altitude: 700 },
      ]),
    ).toBeNull();
  });
});
