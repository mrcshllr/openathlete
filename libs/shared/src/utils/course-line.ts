import { smoothAltitude } from './activity-detection';
import { CourseProfile, courseStretches } from './race-plan';

/** A course is kept as one sample every so many metres */
export const COURSE_STEP_M = 25;
const EARTH_RADIUS_M = 6_371_000;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Metres between two points on the ground, as [latitude, longitude] */
export function metresBetween(
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const dLat = radians(b[0] - a[0]);
  const dLon = radians(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a[0])) * Math.cos(radians(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface LinePoint {
  at: [number, number];
  altitude: number;
}

export interface CourseLine {
  /** Metres, on the line as it is drawn */
  distance: number;
  climb: number;
  descent: number;
  profile: CourseProfile & {
    /** [latitude, longitude] of each sample */
    latlng: [number, number][];
  };
}

/**
 * The course a line draws: sampled every 25 m with its altitude smoothed as
 * for activities, so that slopes read the same on both. Null when it is
 * shorter than two samples.
 */
export function courseAlong(points: LinePoint[]): CourseLine | null {
  const track: (LinePoint & { metres: number })[] = [];
  for (const point of points) {
    const before = track[track.length - 1];
    const metres = before
      ? before.metres + metresBetween(before.at, point.at)
      : 0;
    if (before && metres === before.metres) continue;
    track.push({ ...point, metres });
  }
  const length = track[track.length - 1]?.metres ?? 0;
  if (track.length < 2 || length < 2 * COURSE_STEP_M) return null;

  // One sample every 25 m, between the two points around it
  const distance: number[] = [];
  const raw: number[] = [];
  const latlng: [number, number][] = [];
  let index = 0;
  const sample = (metres: number) => {
    while (index < track.length - 2 && track[index + 1].metres < metres)
      index++;
    const from = track[index];
    const to = track[index + 1];
    const share = (metres - from.metres) / (to.metres - from.metres);
    distance.push(Math.round(metres * 10) / 10);
    raw.push(from.altitude + (to.altitude - from.altitude) * share);
    latlng.push([
      from.at[0] + (to.at[0] - from.at[0]) * share,
      from.at[1] + (to.at[1] - from.at[1]) * share,
    ]);
  };
  for (let metres = 0; metres < length; metres += COURSE_STEP_M) sample(metres);
  sample(length);
  const altitude = smoothAltitude(raw, distance).map(
    (value) => Math.round(value * 10) / 10,
  );

  let climb = 0;
  let descent = 0;
  for (const { from, to, grade } of courseStretches({ distance, altitude })) {
    const rise = grade * (to - from);
    if (rise > 0) climb += rise;
    else descent -= rise;
  }
  return {
    distance: Math.round(length),
    climb: Math.round(climb),
    descent: Math.round(descent),
    profile: { distance, altitude, latlng },
  };
}

/** A point of a planned line, as [latitude, longitude, altitude if known] */
export type PlannedLinePoint = [number, number, number | null];

/**
 * A planned line with an altitude everywhere: between the known ones on a
 * stretch drawn by hand, evenly along the way. Null when none is known.
 */
export function withAltitudes(line: PlannedLinePoint[]): LinePoint[] | null {
  const metres = metresAlong(line);
  // The next known altitude from each point on
  const next: (number | null)[] = [];
  for (let i = line.length - 1, known: number | null = null; i >= 0; i--) {
    if (line[i][2] !== null) known = i;
    next[i] = known;
  }
  const points: LinePoint[] = [];
  let before: number | null = null;
  for (const [i, [latitude, longitude, own]] of line.entries()) {
    if (own !== null) before = i;
    const from = before ?? next[i];
    const to = next[i] ?? before;
    if (from === null || to === null) return null;
    const start = line[from][2] ?? 0;
    const end = line[to][2] ?? 0;
    const span = metres[to] - metres[from];
    const share = span ? (metres[i] - metres[from]) / span : 0;
    points.push({
      at: [latitude, longitude],
      altitude: start + (end - start) * share,
    });
  }
  return points;
}

/** Metres along a line up to each of its points */
export function metresAlong(line: PlannedLinePoint[]): number[] {
  let metres = 0;
  return line.map((point, index) => {
    const before = line[index - 1];
    if (before)
      metres += metresBetween([before[0], before[1]], [point[0], point[1]]);
    return metres;
  });
}
