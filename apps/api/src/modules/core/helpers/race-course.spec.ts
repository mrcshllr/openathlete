import { BadRequestException } from '@nestjs/common';

import { courseFromGpx, courseToGpx } from './race-course';

/** A track going north: 0.001° of latitude is about 111 m */
const gpx = ({
  points,
  waypoints = '',
  route = false,
}: {
  points: [number, number | null][];
  waypoints?: string;
  route?: boolean;
}) => {
  const tag = route ? 'rtept' : 'trkpt';
  const body = points
    .map(
      ([step, ele]) =>
        `<${tag} lat="${(46 + step * 0.001).toFixed(6)}" lon="11.000000">${
          ele === null ? '' : `<ele>${ele}</ele>`
        }</${tag}>`,
    )
    .join('');
  return Buffer.from(
    `<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">${waypoints}${
      route ? `<rte>${body}</rte>` : `<trk><trkseg>${body}</trkseg></trk>`
    }</gpx>`,
  );
};

/** 20 steps up at about 9 %, then 20 down */
const hill: [number, number][] = Array.from({ length: 41 }, (_, step) => [
  step,
  1000 + 10 * (step <= 20 ? step : 40 - step),
]);

describe('courseFromGpx', () => {
  it('samples the track every 25 m and adds up its climb and descent', () => {
    const course = courseFromGpx(gpx({ points: hill }));

    // 40 × 111.2 m
    expect(course.distance).toBeGreaterThan(4400);
    expect(course.distance).toBeLessThan(4500);
    const { distance, altitude, latlng } = course.profile;
    expect(distance[1] - distance[0]).toBe(25);
    expect(distance[distance.length - 1]).toBeCloseTo(course.distance, 0);
    expect(altitude).toHaveLength(distance.length);
    expect(latlng).toHaveLength(distance.length);
    // 200 m up and 200 m down, a little rounded off at the top
    expect(course.climb).toBeGreaterThan(185);
    expect(course.climb).toBeLessThanOrEqual(200);
    expect(course.descent).toBeGreaterThan(185);
    expect(course.descent).toBeLessThanOrEqual(200);
  });

  it('reads a route, which a race course often is', () => {
    const course = courseFromGpx(gpx({ points: hill, route: true }));
    expect(course.distance).toBeGreaterThan(4400);
  });

  it('places the waypoints of the file along the track', () => {
    const course = courseFromGpx(
      gpx({
        points: hill,
        waypoints:
          '<wpt lat="46.020000" lon="11.000100"><name>Summit hut</name></wpt>' +
          '<wpt lat="46.010000" lon="11.000000"><name>Spring</name></wpt>' +
          // 7 km east of the track
          '<wpt lat="46.020000" lon="11.100000"><name>Village</name></wpt>',
      }),
    );
    expect(course.waypoints.map(({ name }) => name)).toEqual([
      'Spring',
      'Summit hut',
    ]);
    expect(course.waypoints[1].distance).toBeGreaterThan(2150);
    expect(course.waypoints[1].distance).toBeLessThan(2300);
    expect(course.waypoints[1]).toMatchObject({
      stopSeconds: 0,
      cutoffSeconds: null,
    });
  });

  it('carries the altitude over a point that has none', () => {
    const points: [number, number | null][] = hill.map(([step, ele]) => [
      step,
      step === 10 ? null : ele,
    ]);
    expect(courseFromGpx(gpx({ points })).climb).toBeGreaterThan(185);
  });

  it('refuses a file without altitude, and one that is no GPX', () => {
    expect(() =>
      courseFromGpx(gpx({ points: hill.map(([step]) => [step, null]) })),
    ).toThrow(new BadRequestException('GPX_NO_ALTITUDE'));
    expect(() => courseFromGpx(Buffer.from('not a gpx'))).toThrow(
      new BadRequestException('GPX_INVALID'),
    );
  });
});

describe('courseToGpx', () => {
  it('writes a file that reads back as the same course, with the plan in its waypoints', () => {
    const course = courseFromGpx(gpx({ points: hill }));
    const file = courseToGpx('Hill & dale', course.profile, [
      { name: 'Summit <hut>', distance: 2224, arrival: 8100 },
      { name: 'Spring', distance: 3300 },
    ]);

    expect(file).toContain('<name>Hill &amp; dale</name>');
    expect(file).toContain('<name>Summit &lt;hut&gt; 2:15</name>');
    const again = courseFromGpx(Buffer.from(file));
    expect(again.distance).toBeCloseTo(course.distance, -1);
    expect(Math.abs(again.climb - course.climb)).toBeLessThan(10);
    expect(again.waypoints.map(({ name }) => name)).toEqual([
      'Summit <hut> 2:15',
      'Spring',
    ]);
    expect(again.waypoints[0].distance).toBeCloseTo(2225, -2);
  });
});
