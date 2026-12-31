import { describe, expect, it } from 'vitest';

import {
  WATCH_FIELDS,
  WATCH_SPORTS,
  defaultWatchSportSettings,
  editableWatchPageRows,
  resizeWatchPage,
  watchMapRows,
  watchPageRows,
  watchSportSettingsSchema,
} from './watch-settings.dto';

describe('watch settings', () => {
  it('has valid defaults for every sport', () => {
    for (const sport of WATCH_SPORTS) {
      const settings = defaultWatchSportSettings(sport);
      expect(watchSportSettingsSchema.parse(settings)).toEqual(settings);
    }
    expect(defaultWatchSportSettings('trailRunning').autoLapMeters).toBeNull();
  });

  it('keeps a field only a newer watch knows, and refuses no page', () => {
    const settings = defaultWatchSportSettings('running');
    const newer = { ...settings, pages: [{ fields: ['someNewField'] }] };
    expect(watchSportSettingsSchema.parse(newer)).toEqual(newer);
    expect(
      watchSportSettingsSchema.safeParse({ ...settings, pages: [] }).success,
    ).toBe(false);
  });

  it('lays a page out as the watch does', () => {
    const page = (count: number) => Array<string>(count).fill('time');
    expect(watchPageRows({ fields: page(3) })).toEqual([[0], [1], [2]]);
    expect(
      watchPageRows({ fields: ['time', 'pace', 'altitudeProfile'] }),
    ).toEqual([[0, 1], [2]]);
    // The single field of 5 and 7 is the last one, at the bottom
    expect(watchPageRows({ fields: page(5) })).toEqual([[0, 1], [2, 3], [4]]);
    expect(watchPageRows({ fields: page(8) })).toHaveLength(4);
  });

  it('takes the rows a page has of its own while they fit its fields', () => {
    const fields = ['pace', 'time', 'heartRate', 'altitudeProfile'];
    const rows = [
      { count: 3, height: 'S' as const },
      { count: 1, height: 'L' as const },
    ];
    expect(watchPageRows({ fields, rows })).toEqual([[0, 1, 2], [3]]);
    expect(editableWatchPageRows({ fields, rows })).toBe(rows);
    expect(watchPageRows({ fields: fields.slice(1), rows })).toEqual([
      [0, 1],
      [2],
    ]);
    expect(editableWatchPageRows({ fields: fields.slice(1) })).toEqual([
      { count: 2, height: 'S' },
      { count: 1, height: 'L' },
    ]);
    const settings = {
      ...defaultWatchSportSettings('running'),
      pages: [
        {
          fields,
          rows,
          styles: [null, { colour: 'zone' }, null, { minutes: 0 }],
        },
      ],
    };
    expect(watchSportSettingsSchema.parse(settings)).toEqual(settings);
  });

  it('takes settings of a watch older than the values under its map', () => {
    const { mapFields, intervalFields, ...older } =
      defaultWatchSportSettings('running');
    expect(mapFields).toEqual(['distance', 'ascent']);
    expect(intervalFields).toHaveLength(4);
    expect(watchSportSettingsSchema.parse(older)).toEqual(older);
    const seven = { ...older, mapFields: Array(7).fill('time') };
    expect(watchSportSettingsSchema.safeParse(seven).success).toBe(false);
  });

  it('takes settings of a watch older than the radius of a waypoint', () => {
    const { waypointRadius, ...older } = defaultWatchSportSettings('hiking');
    expect(waypointRadius).toBe(10);
    expect(watchSportSettingsSchema.parse(older)).toEqual(older);
    expect(
      watchSportSettingsSchema.parse({ ...older, waypointRadius: 50 })
        .waypointRadius,
    ).toBe(50);
    expect(
      watchSportSettingsSchema.safeParse({ ...older, waypointRadius: 0 })
        .success,
    ).toBe(false);
  });

  it('takes settings of a watch older than the climbs of a route', () => {
    const { routeProfile, climbAlerts, ...older } =
      defaultWatchSportSettings('trailRunning');
    expect([routeProfile, climbAlerts]).toEqual([true, true]);
    expect(watchSportSettingsSchema.parse(older)).toEqual(older);
    expect(
      watchSportSettingsSchema.parse({
        ...older,
        routeProfile: false,
        climbAlerts: false,
      }),
    ).toMatchObject({ routeProfile: false, climbAlerts: false });
    expect(Object.keys(WATCH_FIELDS)).toEqual(
      expect.arrayContaining([
        'climbDistance',
        'climbAscent',
        'climbGrade',
        'climbTime',
      ]),
    );
  });

  it('takes settings of a watch older than the weather', () => {
    const { weatherPage, weatherAlerts, ...older } =
      defaultWatchSportSettings('hiking');
    expect([weatherPage, weatherAlerts]).toEqual([true, true]);
    expect(watchSportSettingsSchema.parse(older)).toEqual(older);
    expect(
      watchSportSettingsSchema.parse({
        ...older,
        weatherPage: false,
        weatherAlerts: false,
      }),
    ).toMatchObject({ weatherPage: false, weatherAlerts: false });
  });

  it('lays the values under the map and of the interval page out in one row or two', () => {
    const rows = [1, 2, 3, 4, 5, 6].map((count) =>
      watchMapRows(Array<string>(count).fill('time')).map((row) => row.length),
    );
    expect(rows).toEqual([[1], [2], [2, 1], [2, 2], [3, 2], [3, 3]]);
  });

  it('cuts a page, or fills it with the time', () => {
    expect(resizeWatchPage(['pace', 'power'], 1)).toEqual(['pace']);
    expect(resizeWatchPage(['pace'], 3)).toEqual(['pace', 'time', 'time']);
  });
});
