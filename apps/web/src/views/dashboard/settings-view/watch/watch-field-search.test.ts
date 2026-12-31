import { overwriteGetLocale } from '@/paraglide/runtime';
import { afterAll, describe, expect, it } from 'vitest';

import { WATCH_FIELDS, WatchField } from '@openathlete/shared';

import { isNearly, searchWatchFields } from './watch-field-search';

const fields = Object.keys(WATCH_FIELDS) as WatchField[];
const find = (query: string) => searchWatchFields(query, fields);

describe('search for a field of the watch, in German', () => {
  overwriteGetLocale(() => 'de');
  afterAll(() => overwriteGetLocale(() => 'en'));

  it.each<[string, WatchField]>([
    ['puls', 'heartRate'],
    ['Herzfrequenz', 'heartRate'],
    ['HF', 'heartRate'],
    ['puls max', 'maxHeartRate'],
    ['durchschnitt puls', 'averageHeartRate'],
    ['pace', 'pace'],
    ['Watt', 'power'],
    ['Höhenmeter', 'ascent'],
    ['hohenprofil', 'altitudeProfile'],
    ['kmh', 'speed'],
    ['Ankunft', 'waypointArrival'],
    ['Restzeit Ende', 'endTime'],
    ['letzte runde pace', 'lastLapPace'],
    ['LR-PACE', 'lastLapPace'],
    ['steigungsbereinigt', 'gradeAdjustedPace'],
    ['Schrittfrequenz', 'cadence'],
    ['Uhrzeit', 'clock'],
    ['Temperatur', 'temperature'],
    ['Windchill', 'feelsLike'],
    ['Regen', 'precipitationStart'],
    ['Böen', 'gusts'],
    ['Windrichtung', 'windCompass'],
    // Typos
    ['Kadnez', 'cadence'],
    ['Kaloren', 'calories'],
  ])('finds %s', (query, field) => {
    expect(find(query)[0]).toBe(field);
  });

  it('gives only what fits, each field once', () => {
    const found = find('puls');
    expect(new Set(found).size).toBe(found.length);
    expect(found).not.toContain('pace');
    expect(found).not.toContain('ascent');
    expect(find('xyz')).toEqual([]);
    expect(find('  ')).toEqual(fields);
  });
});

it('takes one wrong letter for a typo, not two', () => {
  expect(isNearly('kadenz', 'kadnez')).toBe(true);
  expect(isNearly('kadenz', 'kadens')).toBe(true);
  expect(isNearly('kadenz', 'kaden')).toBe(true);
  expect(isNearly('kadenz', 'kodens')).toBe(false);
});
