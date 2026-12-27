import { parseGPXWithCustomParser } from '@we-gold/gpxjs';
import { DOMParser } from 'xmldom-qsa';

import { BadRequestException } from '@nestjs/common';

import {
  CourseProfile,
  LinePoint,
  MAX_COURSE_METRES,
  MAX_COURSE_WAYPOINTS,
  RaceWaypointDto,
  courseAlong,
  metresBetween,
} from '@openathlete/shared';

import { MAX_MANUAL_TRACK_POINTS } from './manual-track-import';

/** A waypoint of the file further than this from the track is not on it */
const WAYPOINT_REACH_M = 200;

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

  const line: LinePoint[] = [];
  let altitude: number | null = null;
  for (const point of points) {
    const at = position(point);
    if (!at) continue;
    if (typeof point.elevation === 'number' && Number.isFinite(point.elevation))
      altitude = point.elevation;
    // A course without altitude has no slopes to plan on
    if (altitude !== null) line.push({ at, altitude });
  }
  const course = courseAlong(line);
  if (!course) throw new BadRequestException('GPX_NO_ALTITUDE');
  if (course.distance > MAX_COURSE_METRES)
    throw new BadRequestException('GPX_LIMIT');
  const { distance, latlng } = course.profile;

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
    ...course,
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
