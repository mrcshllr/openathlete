import { smoothAltitude } from './activity-detection';
import { PLAN_STRETCH_M, PlanLeg } from './race-plan';

/**
 * A race looked back on: how the pace held from the first third to the
 * last, uphill, on the flat and downhill, and each waypoint against the
 * plan.
 *
 * Why the thirds: over twelve editions of a 170 km mountain race, runners
 * whose speed varied less between checkpoints finished faster (Suter et al.
 * 2020, https://doi.org/10.3390/ijerph17197074). That is a link across
 * finishers, not a cause: a fitter runner also fades less. The review shows
 * the figures and leaves the verdict to the runner and their coach.
 *
 * Ours, not a study's: thirds of the time in motion, 4 % as the line
 * between flat and slope, a minute of ground before a figure is given.
 */

/** A stretch counts as a slope beyond this, up or down */
const SLOPE = 0.04;
/** Slower than this is standing: the time is not in motion */
const MIN_MOVING_SPEED = 0.3;
/** A kind of ground needs this many seconds in a third to be read */
const MIN_SECONDS = 60;
/** A course and a recording further apart than this are not the same route */
const MAX_LENGTH_GAP = 0.1;

export interface ReviewStream {
  /** Seconds since the start */
  time: number[];
  /** Metres since the start */
  distance: number[];
  altitude?: number[];
  /** Grade-adjusted speed, m/s: read in place of the speed when present */
  gap?: number[];
}

export interface RaceThird {
  /** Mean speed in motion, grade-adjusted when the recording has it, m/s */
  speed: number | null;
  /** The same on climbs, on the flat and on descents */
  up: number | null;
  flat: number | null;
  down: number | null;
}

export interface RaceReviewLeg {
  name: string;
  /** Metres from the start on the course */
  distance: number;
  /** Seconds after the start: as planned, as run, and the difference */
  planned: number;
  actual: number;
  delta: number;
}

export interface RaceReview {
  thirds: RaceThird[];
  /** Change of speed from the first third to the last, in percent */
  fade: number | null;
  /** Null without a plan, or when the recording is not the course */
  legs: RaceReviewLeg[] | null;
}

type Ground = 'up' | 'flat' | 'down';

/** The review of a race from its recording, and its plan when it had one */
export function raceReview(
  stream: ReviewStream,
  plan?: { legs: PlanLeg[]; courseDistance: number } | null,
): RaceReview | null {
  const { time, distance, altitude, gap } = stream;
  const n = Math.min(time.length, distance.length);
  if (n < 2) return null;
  const smooth =
    altitude && altitude.length >= n
      ? smoothAltitude(altitude.slice(0, n), distance.slice(0, n))
      : null;

  // Stretches of about 50 m in motion: their seconds, their metres as the
  // recording adjusts them for the slope, and the ground they are on
  const stretches: { seconds: number; metres: number; ground: Ground }[] = [];
  let start = 0;
  let adjusted = 0;
  for (let i = 1; i < n; i++) {
    const seconds = time[i] - time[i - 1];
    const speed = gap?.[i - 1];
    adjusted +=
      speed !== undefined && speed > 0 && seconds > 0
        ? speed * seconds
        : distance[i] - distance[i - 1];
    const metres = distance[i] - distance[start];
    if (metres < PLAN_STRETCH_M && i < n - 1) continue;
    const elapsed = time[i] - time[start];
    if (elapsed > 0 && metres / elapsed >= MIN_MOVING_SPEED) {
      const grade =
        smooth && metres > 0 ? (smooth[i] - smooth[start]) / metres : 0;
      stretches.push({
        seconds: elapsed,
        metres: adjusted,
        ground: grade > SLOPE ? 'up' : grade < -SLOPE ? 'down' : 'flat',
      });
    }
    start = i;
    adjusted = 0;
  }
  const moving = stretches.reduce((sum, { seconds }) => sum + seconds, 0);
  if (moving < 3 * MIN_SECONDS) return null;

  const sums = [0, 1, 2].map(() => ({
    all: [0, 0],
    up: [0, 0],
    flat: [0, 0],
    down: [0, 0],
  }));
  let passed = 0;
  for (const { seconds, metres, ground } of stretches) {
    // A stretch belongs to the third its middle falls in
    const third = Math.min(
      2,
      Math.floor(((passed + seconds / 2) / moving) * 3),
    );
    passed += seconds;
    for (const key of ['all', ground] as const) {
      sums[third][key][0] += metres;
      sums[third][key][1] += seconds;
    }
  }
  const mean = ([metres, seconds]: number[]) =>
    seconds >= MIN_SECONDS ? metres / seconds : null;
  const thirds = sums.map((third) => ({
    speed: mean(third.all),
    up: mean(third.up),
    flat: mean(third.flat),
    down: mean(third.down),
  }));
  const first = thirds[0].speed;
  const last = thirds[2].speed;

  let legs: RaceReviewLeg[] | null = null;
  const length = distance[n - 1];
  if (
    plan?.legs.length &&
    plan.courseDistance > 0 &&
    Math.abs(length - plan.courseDistance) <=
      MAX_LENGTH_GAP * plan.courseDistance
  ) {
    // A watch and a course never agree to the metre: waypoints keep their
    // share of the way
    const scale = length / plan.courseDistance;
    let at = 0;
    legs = plan.legs.map((leg) => {
      const metres = Math.min(length, leg.distance * scale);
      while (at < n - 1 && distance[at + 1] < metres) at++;
      const span = distance[at + 1] - distance[at];
      const share = span > 0 ? (metres - distance[at]) / span : 1;
      const actual = Math.round(
        time[at] + (time[Math.min(n - 1, at + 1)] - time[at]) * share - time[0],
      );
      return {
        name: leg.name,
        distance: leg.distance,
        planned: leg.arrival,
        actual,
        delta: actual - leg.arrival,
      };
    });
  }

  return {
    thirds,
    fade: first && last ? ((last - first) / first) * 100 : null,
    legs,
  };
}
