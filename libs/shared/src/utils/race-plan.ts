/**
 * A pacing plan for a race, from its course and the athlete's own speed on
 * each slope: when they reach each waypoint, and the margin on its cut-off.
 *
 * How it reckons:
 *   - the course is cut into stretches of about 50 m, each with its slope;
 *   - the speed on a slope is the athlete's own where they have run it
 *     enough, else the shape of the metabolic cost of running on slopes
 *     (Minetti et al. 2002) scaled to the athlete's speed on the flat;
 *   - pace fades over the hours: the second half of the time in motion is
 *     run slower than the first by the athlete's own fade;
 *   - heat and altitude beyond those of training slow a stretch
 *     (race-conditions.ts);
 *   - with a target time the whole plan is scaled to meet it, stops
 *     included. Without one the plan is an estimate, to show as a range.
 *
 * What was measured, on 278 outings of one trail runner over two years, each
 * predicted from the slopes of the twelve weeks before it and without the
 * fade: 2 to 4 hours, half within 10 % and two in three within 20 %; 4 to
 * 8 hours, 16 % too fast in the middle and fewer than half within 20 %. No
 * race and no outing beyond 8 hours was in it. Hence the fade, the target
 * time as the usual way in, and ESTIMATE_SPREAD.
 *
 * Ours, not a study's: the 50 m stretches, the time a slope needs before the
 * athlete's own speed is used, the straight-line fade, the cap on the
 * model's downhill speed and the spread of an estimate.
 *
 * Source:
 *   Minetti AE, Moia C, Roi GS, Susta D, Ferretti G. Energy cost of walking
 *   and running at extreme uphill and downhill slopes. J Appl Physiol
 *   2002;93(3):1039-1046. https://doi.org/10.1152/japplphysiol.01177.2001
 */

/** Length of a stretch the slope is read over, in metres */
export const PLAN_STRETCH_M = 50;
/** An estimate without a target time is shown as this much either side */
export const ESTIMATE_SPREAD = 0.2;
/**
 * The model has runners descend steep ground far faster than they do
 * (Minetti et al. say so of their own figures): downhill it never gives
 * more than this over the flat.
 */
const MAX_DOWNHILL_GAIN = 1.25;
/** Slopes the cost was measured between */
const MODEL_SLOPE = 0.45;

export interface CourseProfile {
  /** Metres from the start, rising */
  distance: number[];
  /** Metres above sea level, one per distance */
  altitude: number[];
}

export interface PlanWaypointInput {
  name: string;
  /** Metres from the start */
  distance: number;
  /** Seconds spent there */
  stopSeconds?: number;
  /** Seconds after the start by which one must have left, if any */
  cutoffSeconds?: number | null;
}

export interface GradeSpeed {
  /** Slope in percent, negative downhill */
  grade: number;
  /** Speed over the ground, m/s */
  speed: number;
}

export interface CourseStretch {
  /** Metres from the start */
  from: number;
  to: number;
  /** Slope as a ratio, negative downhill */
  grade: number;
  /** Metres above sea level, in its middle */
  altitude: number;
}

export interface PlanLeg {
  name: string;
  /** Metres from the start */
  distance: number;
  /** Metres climbed and descended since the waypoint before */
  climb: number;
  descent: number;
  /** Seconds in motion since the waypoint before */
  movingSeconds: number;
  /** Seconds after the start */
  arrival: number;
  departure: number;
  /** Seconds left on the cut-off when leaving; null without a cut-off */
  cutoffMargin: number | null;
}

export interface RacePlan {
  /** One leg per waypoint, then the finish */
  legs: PlanLeg[];
  movingSeconds: number;
  /** Stops included */
  totalSeconds: number;
  /** Whether the plan was scaled to a target, or is an estimate */
  basis: 'target' | 'estimate';
}

/** Metabolic cost of running on a slope, J/(kg·m) (Minetti et al. 2002) */
export function runningCost(slope: number): number {
  const i = Math.max(-MODEL_SLOPE, Math.min(MODEL_SLOPE, slope));
  return (
    155.4 * i ** 5 -
    30.4 * i ** 4 -
    43.3 * i ** 3 +
    46.3 * i ** 2 +
    19.5 * i +
    3.6
  );
}

/** Speed on a slope over speed on the flat at the same metabolic power */
export function modelSpeedRatio(slope: number): number {
  const ratio = runningCost(0) / runningCost(slope);
  return slope < 0 ? Math.min(MAX_DOWNHILL_GAIN, ratio) : ratio;
}

/** The course as stretches of about 50 m, each with its slope */
export function courseStretches(profile: CourseProfile): CourseStretch[] {
  const { distance, altitude } = profile;
  const n = Math.min(distance.length, altitude.length);
  const stretches: CourseStretch[] = [];
  let start = 0;
  for (let i = 1; i < n; i++) {
    const metres = distance[i] - distance[start];
    // The last metres make a stretch of their own, however short
    if (metres < PLAN_STRETCH_M && i < n - 1) continue;
    if (metres > 0) {
      stretches.push({
        from: distance[start],
        to: distance[i],
        grade: (altitude[i] - altitude[start]) / metres,
        altitude: (altitude[i] + altitude[start]) / 2,
      });
    }
    start = i;
  }
  return stretches;
}

/**
 * The speed to expect on any slope. Between two slopes the athlete has run,
 * their speeds are joined in a straight line; beyond the steepest they have
 * run, and when they have run none, the model takes over from the nearest
 * speed known, or from the speed on the flat.
 */
export function speedOnSlope(
  own: GradeSpeed[],
  flatSpeed: number,
): (slope: number) => number {
  const known = own
    .filter(({ speed }) => speed > 0)
    .map(({ grade, speed }) => ({ slope: grade / 100, speed }))
    .sort((a, b) => a.slope - b.slope);
  return (slope) => {
    if (!known.length) return flatSpeed * modelSpeedRatio(slope);
    const above = known.findIndex((point) => point.slope >= slope);
    if (above === 0 || above === -1) {
      // Beyond what the athlete has run: the model's shape from there on
      const edge = above === 0 ? known[0] : known[known.length - 1];
      return (
        edge.speed * (modelSpeedRatio(slope) / modelSpeedRatio(edge.slope))
      );
    }
    const low = known[above - 1];
    const high = known[above];
    const share = (slope - low.slope) / (high.slope - low.slope);
    return low.speed + (high.speed - low.speed) * share;
  };
}

/**
 * How much slower than its start a moment of the race is run, as a factor
 * on speed: a straight line over the time in motion, such that the second
 * half is `fade` slower than the first (0.1: 10 %).
 */
function fadeAt(fade: number, share: number): number {
  const slope = fade / (0.5 + 0.25 * fade);
  return 1 - slope * Math.min(1, Math.max(0, share));
}

interface PlanInput {
  profile: CourseProfile;
  waypoints: PlanWaypointInput[];
  /** Speed on any slope, m/s: see speedOnSlope */
  speed: (slope: number) => number;
  /** Second half slower than the first by this share; 0 for an even pace */
  fade?: number;
  /** Seconds from start to finish, stops included; none for an estimate */
  targetSeconds?: number | null;
  /**
   * Factor on the speed at an altitude of the course, for its heat and
   * height: see raceConditions
   */
  conditions?: (altitude: number) => number;
}

/** Seconds in motion along the course, the fade spread over `total` */
function moving(
  stretches: CourseStretch[],
  speed: (stretch: CourseStretch) => number,
  scale: number,
  fade: number,
  total: number,
): number[] {
  let elapsed = 0;
  return stretches.map((stretch) => {
    const pace = scale * speed(stretch) * fadeAt(fade, elapsed / total);
    elapsed += (stretch.to - stretch.from) / pace;
    return elapsed;
  });
}

/** The plan of a race, or null when the course or the speeds say nothing */
export function planRace({
  profile,
  waypoints,
  speed: onSlope,
  fade = 0,
  targetSeconds,
  conditions,
}: PlanInput): RacePlan | null {
  const stretches = courseStretches(profile);
  if (!stretches.length) return null;
  const speed = ({ grade, altitude }: CourseStretch) =>
    onSlope(grade) * (conditions?.(altitude) ?? 1);
  const finish = stretches[stretches.length - 1].to;
  const stops = waypoints
    .filter(({ distance }) => distance > 0 && distance < finish)
    .sort((a, b) => a.distance - b.distance);
  const stopped = stops.reduce(
    (sum, { stopSeconds }) => sum + (stopSeconds ?? 0),
    0,
  );

  let ends: number[];
  const target = targetSeconds ? targetSeconds - stopped : null;
  if (target !== null) {
    if (!(target > 0)) return null;
    // Faster or slower throughout until the time in motion meets the target
    let low = 0.01;
    let high = 100;
    for (let step = 0; step < 60; step++) {
      const scale = Math.sqrt(low * high);
      const end = moving(stretches, speed, scale, fade, target).at(-1)!;
      if (end > target) low = scale;
      else high = scale;
    }
    ends = moving(stretches, speed, Math.sqrt(low * high), fade, target);
  } else {
    // The fade runs over the time in motion, which it changes: settle both
    let total = moving(stretches, speed, 1, 0, 1).at(-1)!;
    for (let step = 0; step < 20; step++) {
      total = moving(stretches, speed, 1, fade, total).at(-1)!;
    }
    ends = moving(stretches, speed, 1, fade, total);
  }
  if (!ends.every((end) => Number.isFinite(end) && end > 0)) return null;

  const legs: PlanLeg[] = [];
  let index = 0;
  let waited = 0;
  let movedBefore = 0;
  let reached = 0;
  const leg = (
    name: string,
    distance: number,
    stopSeconds: number,
    cutoffSeconds: number | null,
  ) => {
    let climb = 0;
    let descent = 0;
    let moved = movedBefore;
    for (; index < stretches.length; index++) {
      const { from, to, grade } = stretches[index];
      if (from >= distance) break;
      // A waypoint within a stretch takes the part of it up to there
      const until = Math.min(to, distance);
      const start = index ? ends[index - 1] : 0;
      moved = start + ((ends[index] - start) * (until - from)) / (to - from);
      const rise = grade * (until - Math.max(from, reached));
      if (rise > 0) climb += rise;
      else descent -= rise;
      if (to > distance) break;
    }
    reached = distance;
    const arrival = moved + waited;
    waited += stopSeconds;
    legs.push({
      name,
      distance,
      climb: Math.round(climb),
      descent: Math.round(descent),
      movingSeconds: Math.round(moved - movedBefore),
      arrival: Math.round(arrival),
      departure: Math.round(arrival + stopSeconds),
      cutoffMargin:
        cutoffSeconds == null
          ? null
          : Math.round(cutoffSeconds - arrival - stopSeconds),
    });
    movedBefore = moved;
  };
  for (const stop of stops) {
    leg(
      stop.name,
      stop.distance,
      stop.stopSeconds ?? 0,
      stop.cutoffSeconds ?? null,
    );
  }
  leg('', finish, 0, null);

  const movingSeconds = Math.round(ends[ends.length - 1]);
  return {
    legs,
    movingSeconds,
    totalSeconds: movingSeconds + stopped,
    basis: target !== null ? 'target' : 'estimate',
  };
}
