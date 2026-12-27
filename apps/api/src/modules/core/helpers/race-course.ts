import { parseGPXWithCustomParser } from '@we-gold/gpxjs';
import { DOMParser } from 'xmldom-qsa';

import { BadRequestException } from '@nestjs/common';

import {
  CourseProfile,
  MAX_COURSE_METRES,
  MAX_COURSE_WAYPOINTS,
  RaceWaypointDto,
  courseStretches,
  smoothAltitude,
} from '@openathlete/shared';

import { MAX_MANUAL_TRACK_POINTS } from './manual-track-import';

/** The course is kept as one sample every so many metres */
export const COURSE_STEP_M = 25;
/** A waypoint of the file further than this from the track is not on it */
const WAYPOINT_REACH_M = 200;
const EARTH_RADIUS_M = 6_371_000;

export interface StoredCourseProfile extends CourseProfile {
  /** [latitude, longitude] of each sample */
  latlng: [number, number][];
}

export interface ParsedCourse {
  /** What the file calls the line; empty when it has no name */
  name: string;
  distance: number;
  climb: number;
  descent: number;
  profile: StoredCourseProfile;
  /** The waypoints the file names along the track */
  waypoints: RaceWaypointDto[];
}

type GpxPoint = {
  name?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  elevation?: unknown;
};

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Metres between two points on the ground */
function metresBetween(a: [number, number], b: [number, number]): number {
  const dLat = radians(b[0] - a[0]);
  const dLon = radians(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a[0])) * Math.cos(radians(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

const position = (point: GpxPoint): [number, number] | null =>
  typeof point.latitude === 'number' &&
  typeof point.longitude === 'number' &&
  Number.isFinite(point.latitude) &&
  Number.isFinite(point.longitude)
    ? [point.latitude, point.longitude]
    : null;

/**
 * The course a GPX file draws: its first track, else its first route, since
 * a race course has no times. Sampled every 25 m with its altitude smoothed
 * as for activities, so that slopes read the same on both.
 */
export function courseFromGpx(buffer: Buffer): ParsedCourse {
  let points: GpxPoint[] | undefined;
  let name = '';
  let named: GpxPoint[];
  try {
    const [parsed, error] = parseGPXWithCustomParser(
      buffer.toString('utf-8'),
      (text) => new DOMParser().parseFromString(text, 'text/xml'),
    );
    if (error || !parsed) throw error;
    const lines = [...(parsed.tracks ?? []), ...(parsed.routes ?? [])] as {
      name?: unknown;
      points?: GpxPoint[];
    }[];
    const line = lines.find(({ points }) => (points?.length ?? 0) > 1);
    points = line?.points;
    // Tracks are often unnamed in a file that is
    name =
      [line?.name, parsed.metadata?.name]
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .find(Boolean) ?? '';
    named = (parsed.waypoints ?? []) as GpxPoint[];
  } catch {
    throw new BadRequestException('GPX_INVALID');
  }
  if (!points) throw new BadRequestException('GPX_INVALID');
  if (points.length > MAX_MANUAL_TRACK_POINTS)
    throw new BadRequestException('GPX_LIMIT');

  // The track as it is drawn, with the metres run up to each point
  const track: { at: [number, number]; metres: number; altitude: number }[] =
    [];
  let altitude: number | null = null;
  for (const point of points) {
    const at = position(point);
    if (!at) continue;
    if (typeof point.elevation === 'number' && Number.isFinite(point.elevation))
      altitude = point.elevation;
    // A course without altitude has no slopes to plan on
    if (altitude === null) continue;
    const before = track[track.length - 1];
    const metres = before ? before.metres + metresBetween(before.at, at) : 0;
    if (before && metres === before.metres) continue;
    track.push({ at, metres, altitude });
  }
  const length = track[track.length - 1]?.metres ?? 0;
  if (track.length < 2 || length < 2 * COURSE_STEP_M)
    throw new BadRequestException('GPX_NO_ALTITUDE');
  if (length > MAX_COURSE_METRES) throw new BadRequestException('GPX_LIMIT');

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
  const smooth = smoothAltitude(raw, distance).map(
    (value) => Math.round(value * 10) / 10,
  );

  let climb = 0;
  let descent = 0;
  for (const { from, to, grade } of courseStretches({
    distance,
    altitude: smooth,
  })) {
    const rise = grade * (to - from);
    if (rise > 0) climb += rise;
    else descent -= rise;
  }

  // The file's own waypoints, where they lie on the track
  const waypoints: RaceWaypointDto[] = [];
  for (const point of named) {
    const at = position(point);
    const name = typeof point.name === 'string' ? point.name.trim() : '';
    if (!at || !name) continue;
    let best = -1;
    let reach = WAYPOINT_REACH_M;
    for (let i = 0; i < latlng.length; i++) {
      const metres = metresBetween(at, latlng[i]);
      if (metres < reach) {
        reach = metres;
        best = i;
      }
    }
    if (best <= 0 || best >= latlng.length - 1) continue;
    waypoints.push({
      name: name.slice(0, 60),
      distance: distance[best],
      stopSeconds: 0,
      cutoffSeconds: null,
    });
  }
  waypoints.sort((a, b) => a.distance - b.distance);

  return {
    name,
    distance: Math.round(length),
    climb: Math.round(climb),
    descent: Math.round(descent),
    profile: { distance, altitude: smooth, latlng },
    waypoints: waypoints.slice(0, MAX_COURSE_WAYPOINTS),
  };
}

const escapeXml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** 8100 s as "2:15" */
const raceTime = (seconds: number) => {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
};

/**
 * The course as a GPX file to follow on a watch: its track, and each
 * waypoint of the plan named with the race time planned there ("Summit
 * 2:15"), since watches show a waypoint's name and take no times of their
 * own.
 */
export function courseToGpx(
  name: string,
  profile: StoredCourseProfile,
  waypoints: { name: string; distance: number; arrival?: number }[],
): string {
  // The sample of the course nearest to a distance
  const at = (metres: number) => {
    let low = 0;
    let high = profile.distance.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (profile.distance[middle] < metres) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  const point = (tag: string, index: number, inner: string) =>
    `<${tag} lat="${profile.latlng[index][0].toFixed(7)}" lon="${profile.latlng[index][1].toFixed(7)}"><ele>${profile.altitude[index].toFixed(1)}</ele>${inner}</${tag}>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="OpenAthlete" xmlns="http://www.topografix.com/GPX/1/1">',
    `  <metadata><name>${escapeXml(name)}</name></metadata>`,
    ...waypoints.map(
      (waypoint) =>
        `  ${point(
          'wpt',
          at(waypoint.distance),
          `<name>${escapeXml(
            waypoint.arrival === undefined
              ? waypoint.name
              : `${waypoint.name} ${raceTime(waypoint.arrival)}`,
            // A type Suunto draws as an aid station; other watches skip it
          )}</name><type>Aid_station</type>`,
        )}`,
    ),
    `  <trk><name>${escapeXml(name)}</name><trkseg>`,
    ...profile.latlng.map((_, index) => `    ${point('trkpt', index, '')}`),
    '  </trkseg></trk>',
    '</gpx>',
    '',
  ].join('\n');
}
