import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  WATCH_DEFAULT_INTERVAL_FIELDS,
  WATCH_DEFAULT_MAP_FIELDS,
  WATCH_DEFAULT_WAYPOINT_RADIUS,
  WATCH_FIELDS,
  WATCH_MAP_LAYERS,
  WATCH_MAP_OVERLAYS,
  WATCH_MAP_SEASONS,
  WATCH_MAX_INTERVAL_FIELDS,
  WATCH_MAX_MAP_FIELDS,
  WATCH_MAX_ROW_FIELDS,
  WATCH_ROW_WEIGHTS,
  WATCH_SPORTS,
  WATCH_WAYPOINT_RADII,
  defaultWatchCadence,
  defaultWatchSportSettings,
} from '@openathlete/shared';

import { FACE_VALUES, LABEL_NAMES_UNIT } from './watch-face-values';

const swift = (file: string, folder = 'Model') =>
  readFileSync(
    resolve(
      import.meta.dirname,
      '../../../../../../watch/OpenAthleteWatch',
      folder,
      file,
    ),
    'utf8',
  );

/** The cases of an enum, up to its first property */
const cases = (source: string, name: string) =>
  source
    .split(`enum ${name}:`)[1]
    .split('var id')[0]
    .split('\n')
    .filter((line) => line.trim().startsWith('case '))
    .flatMap((line) => line.trim().slice(5).split(/,\s*/));

// The app offers what the watch app knows, by the same names
describe('watch app sources', () => {
  it('knows the sports and fields of the watch app', () => {
    expect(cases(swift('Sport.swift'), 'Sport')).toEqual([...WATCH_SPORTS]);
    expect(cases(swift('DataField.swift'), 'DataField')).toEqual(
      Object.keys(WATCH_FIELDS),
    );
  });

  it('lists each field in the groups of the watch', () => {
    const body = swift('DataField.swift')
      .split('var categories: [Category] {')[1]
      .split('var title')[0];
    const groups: Record<string, string[]> = {};
    for (const [, names, list] of body.matchAll(
      /case ([^:]+):\s*return \[([^\]]+)\]/g,
    )) {
      for (const name of names.matchAll(/\.(\w+)/g)) {
        groups[name[1]] = [...list.matchAll(/\.(\w+)/g)].map((m) => m[1]);
      }
    }
    expect(groups).toEqual(WATCH_FIELDS);
  });

  it('labels the fields of the previews as the watch does', () => {
    const source = swift('DataField.swift');
    const body = source
      .split('var label: String {')[1]
      .split('/// What the field shows')[0];
    const labels: Record<string, string> = {};
    for (const [, names, label] of body.matchAll(
      /case ([^:]+):\s*return "([^"]+)"/g,
    )) {
      for (const [, name] of names.matchAll(/\.(\w+)/g)) labels[name] = label;
    }
    expect(labels).toEqual(
      Object.fromEntries(
        Object.entries(FACE_VALUES).map(([field, [label]]) => [field, label]),
      ),
    );
    const units = source
      .split('var labelNamesUnit: Bool {')[1]
      .split('return true')[0];
    expect([...units.matchAll(/\.(\w+)/g)].map((m) => m[1])).toEqual([
      ...LABEL_NAMES_UNIT,
    ]);
  });

  it('has the values under the map of the watch', () => {
    const source = swift('SportSettings.swift');
    const [, list] = source.match(/defaultMapFields[^=]*= \[([^\]]+)\]/)!;
    expect([...list.matchAll(/\.(\w+)/g)].map((m) => m[1])).toEqual([
      ...WATCH_DEFAULT_MAP_FIELDS,
    ]);
    expect(source).toContain(`maxMapFields = ${WATCH_MAX_MAP_FIELDS}\n`);
  });

  it('has the values of the interval page of the watch', () => {
    const source = swift('SportSettings.swift');
    const [, list] = source.match(/defaultIntervalFields[^=]*= \[([^\]]+)\]/)!;
    expect([...list.matchAll(/\.(\w+)/g)].map((m) => m[1])).toEqual([
      ...WATCH_DEFAULT_INTERVAL_FIELDS,
    ]);
    expect(source).toContain(
      `maxIntervalFields = ${WATCH_MAX_INTERVAL_FIELDS}\n`,
    );
  });

  it('offers what the watch can lay over the map', () => {
    expect(cases(swift('Slope.swift', 'Map'), 'MapOverlay')).toEqual([
      ...WATCH_MAP_OVERLAYS,
    ]);
    expect(cases(swift('MapStyle.swift', 'Map'), 'MapSeason')).toEqual([
      ...WATCH_MAP_SEASONS,
    ]);
    const layers = [
      ...swift('MapStyle.swift', 'Map')
        .split('var layers: [MapLayer] {')[1]
        .split('/// What the vector map shows')[0]
        .matchAll(/case \.(\w+): return \[([^\]]+)\]/g),
    ].map(([, season, list]) => [
      season,
      [...list.matchAll(/\.(\w+)/g)].map((m) => m[1]),
    ]);
    expect(Object.fromEntries(layers)).toEqual(WATCH_MAP_LAYERS);
  });

  it('gives the rows of a page the heights of the watch', () => {
    const source = swift('PageRow.swift');
    const weights = [...source.matchAll(/case \.\w+: return ([\d.]+)/g)].map(
      ([, weight]) => Number(weight),
    );
    expect(weights).toEqual(Object.values(WATCH_ROW_WEIGHTS));
    expect(source).toContain(`maxFields = ${WATCH_MAX_ROW_FIELDS}\n`);
  });

  it('aims at the cadence of the watch', () => {
    const body = swift('SportSettings.swift')
      .split('func cadenceBand(')[1]
      .split('let low')[0];
    for (const [sport, kind] of [
      ['running', 'run'],
      ['roadBike', 'bike'],
      ['skiTouring', 'ski'],
      ['hiking', 'walk'],
    ] as const) {
      const { low, high } = defaultWatchCadence(sport);
      expect(body).toContain(`case .${kind}: usual = (${low}, ${high})`);
    }
  });

  it('offers the radii of a waypoint of the watch', () => {
    const [, list] = swift('SportSettings.swift').match(
      /waypointRadii: \[Double\] = \[([^\]]+)\]/,
    )!;
    const radii = list.split(',').map(Number);
    expect(radii).toEqual([...WATCH_WAYPOINT_RADII]);
    // Without the setting, the watch takes the first
    expect(radii[0]).toBe(WATCH_DEFAULT_WAYPOINT_RADIUS);
  });

  it('starts from the default pages of the watch', () => {
    const body = swift('SportSettings.swift').split(
      'static func defaults(for sport: Sport)',
    )[1];
    const pagesOf = (kind: string) =>
      [
        ...body
          .split(`case .${kind}:`)[1]
          .split('autoLapMeters')[0]
          .matchAll(/DataPage\(\[([^\]]+)\]\)/g),
      ].map(([, list]) => ({
        fields: [...list.matchAll(/\.(\w+)/g)].map((m) => m[1]),
      }));
    for (const [sport, kind] of [
      ['running', 'run'],
      ['roadBike', 'bike'],
      ['skiTouring', 'ski'],
      ['hiking', 'walk'],
    ] as const) {
      expect(defaultWatchSportSettings(sport).pages).toEqual(pagesOf(kind));
    }
  });
});
