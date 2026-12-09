import { ActivityProfileKind } from '@openathlete/database';
import {
  ActivityStream,
  SPORT_TYPE,
  smoothAltitude,
  supportsCyclingAnalysis,
} from '@openathlete/shared';

export interface ProfileBin {
  kind: ActivityProfileKind;
  bin: number;
  seconds: number;
  value: number;
}

const RUNNING = new Set<string>([SPORT_TYPE.RUNNING, SPORT_TYPE.TRAIL_RUNNING]);

/** Sports where slope decides the pace, on top of running and cycling */
const CLIMBING = new Set<string>([
  SPORT_TYPE.HIKING,
  SPORT_TYPE.BACKCOUNTRY_SKI,
  SPORT_TYPE.NORDIC_SKI,
  SPORT_TYPE.ROLLER_SKI,
  SPORT_TYPE.SNOWSHOE,
]);

/** Slope is read over this distance: shorter, it is altitude noise */
const GRADE_SEGMENT_M = 50;
/** Up to this slope each percent is a bin of its own */
const FINE_GRADE_PERCENT = 25;
/**
 * Steeper ground is filed in steps of 5 % (26-30 as 30), 50 % and beyond as
 * 50: too little time is spent at each percent to read a speed, but the
 * metres are real. On alpine trail runs about a third of the climb and of
 * the descent lies beyond 25 %.
 */
const STEEP_GRADE_STEP = 5;
const MAX_GRADE_PERCENT = 50;

/** The bin of a slope in percent */
export function gradeBin(percent: number): number {
  const steepness = Math.abs(percent);
  if (steepness <= FINE_GRADE_PERCENT) return percent;
  const filed = Math.min(
    MAX_GRADE_PERCENT,
    Math.ceil(steepness / STEEP_GRADE_STEP) * STEEP_GRADE_STEP,
  );
  return Math.sign(percent) * filed;
}
const MIN_MOVING_SPEED = 0.3;
/** Heart rate lags behind the first minutes of an effort */
const HEART_RATE_WARMUP_S = 5 * 60;
const SPEED_BANDS_PER_KMH = 2;
const POWER_BAND_W = 10;
/** Shorter outings say nothing of how an effort holds */
const DRIFT_MIN_SECONDS = 60 * 60;

/** Vertical speed by slope, over stretches of about 50 m in motion */
function gradeBins(stream: ActivityStream): ProfileBin[] {
  const { time, distance, altitude } = stream;
  if (!time?.length || !distance?.length || !altitude?.length) return [];
  const n = Math.min(time.length, distance.length, altitude.length);
  const smooth = smoothAltitude(altitude.slice(0, n), distance.slice(0, n));

  const bins = new Map<number, { seconds: number; vertical: number }>();
  let start = 0;
  for (let i = 1; i < n; i++) {
    const metres = distance[i] - distance[start];
    if (metres < GRADE_SEGMENT_M) continue;
    const seconds = time[i] - time[start];
    const climbed = smooth[i] - smooth[start];
    if (seconds > 0 && metres / seconds >= MIN_MOVING_SPEED) {
      const percent = Math.round((climbed / metres) * 100);
      if (percent !== 0) {
        const key = gradeBin(percent);
        const bin = bins.get(key) ?? { seconds: 0, vertical: 0 };
        bin.seconds += seconds;
        bin.vertical += Math.abs(climbed);
        bins.set(key, bin);
      }
    }
    start = i;
  }
  return [...bins].map(([bin, { seconds, vertical }]) => ({
    kind: 'GRADE',
    bin,
    seconds,
    value: (vertical / seconds) * 3600,
  }));
}

/** A stretch is about flat within this slope, up or down */
const FLAT_GRADE = 0.04;

/**
 * Which samples lie on about flat ground: the run is cut into stretches of
 * about 50 m, their slope read on smoothed altitude, as for the slopes.
 * Null without altitude: a treadmill run is flat all along.
 */
function flatStretches(stream: ActivityStream): boolean[] | null {
  const { time, distance, altitude } = stream;
  if (!time?.length || !distance?.length || !altitude?.length) return null;
  const n = Math.min(time.length, distance.length, altitude.length);
  const smooth = smoothAltitude(altitude.slice(0, n), distance.slice(0, n));
  const flat = new Array<boolean>(time.length).fill(false);
  let start = 0;
  for (let i = 1; i < n; i++) {
    const metres = distance[i] - distance[start];
    if (metres < GRADE_SEGMENT_M && i < n - 1) continue;
    const grade = metres > 0 ? (smooth[i] - smooth[start]) / metres : 0;
    if (Math.abs(grade) <= FLAT_GRADE) flat.fill(true, start, i);
    start = i;
  }
  return flat;
}

/** Climbs the training check reads: steep enough to be a climb, not a scramble */
const CLIMB_MIN_GRADE = 0.1;
const CLIMB_MAX_GRADE = 0.35;
/** Classes of slope of five percent, slices of vertical speed of 50 m/h */
const CLIMB_CLASS_PERCENT = 5;
const CLIMB_SLICE_MH = 50;
const CLIMB_SLICES = 100;

/** The band of a climb: its class of slope, then its slice of vertical speed */
export function climbBand(grade: number, verticalSpeed: number): number {
  // In tenths of a percent: 0.15 - 0.1 is not quite 0.05 in floating point
  const tenths = Math.round((grade - CLIMB_MIN_GRADE) * 1000);
  const slope = Math.min(
    Math.floor(tenths / (CLIMB_CLASS_PERCENT * 10)),
    Math.round(
      ((CLIMB_MAX_GRADE - CLIMB_MIN_GRADE) * 100) / CLIMB_CLASS_PERCENT,
    ) - 1,
  );
  const slice = Math.min(
    Math.floor(verticalSpeed / CLIMB_SLICE_MH),
    CLIMB_SLICES - 1,
  );
  return slope * CLIMB_SLICES + slice;
}

/**
 * Mean heart rate on the climbs of a run, by slope and vertical speed: on a
 * climb of 10 to 35 %, vertical speed is the output, as speed is on the
 * flat. Stretches of about 50 m on smoothed altitude, as for the slopes.
 */
function climbBins(stream: ActivityStream): ProfileBin[] {
  const { time, distance, altitude, heartrate } = stream;
  if (
    !time?.length ||
    !distance?.length ||
    !altitude?.length ||
    !heartrate?.length
  ) {
    return [];
  }
  const n = Math.min(
    time.length,
    distance.length,
    altitude.length,
    heartrate.length,
  );
  const smooth = smoothAltitude(altitude.slice(0, n), distance.slice(0, n));
  const bins = new Map<number, { seconds: number; beats: number }>();
  let start = 0;
  for (let i = 1; i < n; i++) {
    const metres = distance[i] - distance[start];
    if (metres < GRADE_SEGMENT_M) continue;
    const seconds = time[i] - time[start];
    const grade = (smooth[i] - smooth[start]) / metres;
    if (
      time[start] - time[0] >= HEART_RATE_WARMUP_S &&
      seconds > 0 &&
      metres / seconds >= MIN_MOVING_SPEED &&
      grade >= CLIMB_MIN_GRADE &&
      grade <= CLIMB_MAX_GRADE
    ) {
      let beats = 0;
      let measured = 0;
      for (let j = start; j < i; j++) {
        const step = time[j + 1] - time[j];
        if (!(step > 0) || !(heartrate[j] > 0)) continue;
        beats += heartrate[j] * step;
        measured += step;
      }
      if (measured > 0) {
        const key = climbBand(
          grade,
          ((smooth[i] - smooth[start]) / seconds) * 3600,
        );
        const bin = bins.get(key) ?? { seconds: 0, beats: 0 };
        bin.seconds += measured;
        bin.beats += beats;
        bins.set(key, bin);
      }
    }
    start = i;
  }
  return [...bins].map(([bin, { seconds, beats }]) => ({
    kind: 'CLIMB_RATE',
    bin,
    seconds,
    value: beats / seconds,
  }));
}

/** Mean heart rate at each output: speed adjusted for slope, or power */
function outputBins(
  stream: ActivityStream,
  kind: 'SPEED' | 'POWER' | 'FLAT_SPEED' | 'FLAT_POWER',
  output: number[],
  band: (value: number) => number,
  /** Samples to keep; all of them when null */
  keep: boolean[] | null = null,
): ProfileBin[] {
  const { time, heartrate } = stream;
  if (!time?.length || !heartrate?.length) return [];
  const bins = new Map<number, { seconds: number; beats: number }>();
  const n = Math.min(time.length, heartrate.length, output.length);
  for (let i = 0; i < n - 1; i++) {
    const seconds = time[i + 1] - time[i];
    if (
      time[i] - time[0] < HEART_RATE_WARMUP_S ||
      !(seconds > 0) ||
      !(heartrate[i] > 0) ||
      !(output[i] > 0) ||
      (keep && !keep[i])
    ) {
      continue;
    }
    const key = band(output[i]);
    const bin = bins.get(key) ?? { seconds: 0, beats: 0 };
    bin.seconds += seconds;
    bin.beats += heartrate[i] * seconds;
    bins.set(key, bin);
  }
  return [...bins].map(([bin, { seconds, beats }]) => ({
    kind,
    bin,
    seconds,
    value: beats / seconds,
  }));
}

/** Time-weighted mean of a series between two moments */
function meanBetween(
  values: number[],
  time: number[],
  from: number,
  to: number,
): number | null {
  let sum = 0;
  let weight = 0;
  for (let i = 0; i < Math.min(values.length, time.length) - 1; i++) {
    if (time[i] < from || time[i] >= to || !(values[i] > 0)) continue;
    const seconds = time[i + 1] - time[i];
    if (!(seconds > 0)) continue;
    sum += values[i] * seconds;
    weight += seconds;
  }
  return weight > 0 ? sum / weight : null;
}

/** How much a series moved from the first third of an outing to the last */
function drift(
  kind: ActivityProfileKind,
  values: number[] | undefined,
  time: number[],
  /** -1 when a drop is what degrades, as for speed */
  sign: 1 | -1,
): ProfileBin[] {
  if (!values?.length) return [];
  const start = time[0];
  const seconds = time[time.length - 1] - start;
  if (seconds < DRIFT_MIN_SECONDS) return [];
  const first = meanBetween(values, time, start, start + seconds / 3);
  const last = meanBetween(values, time, start + (seconds * 2) / 3, Infinity);
  if (!first || !last) return [];
  return [
    { kind, bin: 0, seconds, value: sign * ((last - first) / first) * 100 },
  ];
}

/** Summarises a recording. Slope stays out of a sport it does not shape. */
export function activityProfile(
  stream: ActivityStream,
  sport: string,
): ProfileBin[] {
  const { time, gap, watts, heartrate } = stream;
  const running = RUNNING.has(sport);
  const cycling = supportsCyclingAnalysis(sport, 'profile');
  if (!running && !cycling && !CLIMBING.has(sport)) return [];
  const riding = cycling && !!watts?.some((value) => value > 0);
  // Heart rate against output only holds on about flat ground: on a slope
  // it follows the climb before, the descent, the walking. The training
  // check compares runs on these stretches alone.
  const flat = running ? flatStretches(stream) : null;
  const powered = running && !!watts?.some((value) => value > 0);
  return [
    ...gradeBins(stream),
    ...(running && gap
      ? outputBins(stream, 'SPEED', gap, (speed) =>
          Math.floor(speed * 3.6 * SPEED_BANDS_PER_KMH),
        )
      : []),
    ...(running && gap
      ? outputBins(
          stream,
          'FLAT_SPEED',
          gap,
          (speed) => Math.floor(speed * 3.6 * SPEED_BANDS_PER_KMH),
          flat,
        )
      : []),
    ...(powered
      ? outputBins(
          stream,
          'FLAT_POWER',
          watts!,
          (power) => Math.floor(power / POWER_BAND_W),
          flat,
        )
      : []),
    ...(running ? climbBins(stream) : []),
    ...(riding
      ? outputBins(stream, 'POWER', watts!, (power) =>
          Math.floor(power / POWER_BAND_W),
        )
      : []),
    ...(time?.length && (running || cycling)
      ? [
          ...(running ? drift('DRIFT_PACE', gap, time, -1) : []),
          ...(riding ? drift('DRIFT_POWER', watts, time, -1) : []),
          ...drift('DRIFT_HEARTRATE', heartrate, time, 1),
        ]
      : []),
  ];
}
