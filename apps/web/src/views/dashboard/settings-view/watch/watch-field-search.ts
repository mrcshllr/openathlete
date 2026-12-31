import { m } from '@/paraglide/messages';

import {
  WATCH_FIELDS,
  WatchField,
  WatchFieldCategory,
} from '@openathlete/shared';

import { FACE_VALUES } from './watch-face-values';
import { WATCH_CATEGORY_LABELS, watchFieldLabel } from './watch-labels';

const groupsOf = (field: WatchField): readonly WatchFieldCategory[] =>
  WATCH_FIELDS[field];

/** Other words people use for what a field shows, by its groups and its name */
function otherWords(field: WatchField): string[] {
  const groups = groupsOf(field);
  const named = (pattern: RegExp) => pattern.test(field);
  const label = watchFieldLabel(field);
  const words: [boolean, () => string][] = [
    [groups.includes('heartRate'), m.watch_search_heart_rate],
    [groups.includes('pace'), m.watch_search_pace],
    [
      groups.includes('speed') && !named(/ascent|vertical|climbRate/i),
      m.watch_search_speed,
    ],
    [groups.includes('power'), m.watch_search_power],
    [named(/ascent$|routeProgress/i), m.watch_search_ascent],
    [named(/descent$/i), m.watch_search_descent],
    [named(/^altitude/), m.watch_search_altitude],
    [named(/^grade(Slope)?$|climbGrade/), m.watch_search_grade],
    [label.includes('Ø'), m.watch_search_average],
    [named(/max|best/i), m.watch_search_max],
    [named(/cadence/i), m.watch_search_cadence],
    [groups.includes('time'), m.watch_search_time],
    [field === 'clock', m.watch_search_clock],
    [field === 'calories', m.watch_search_calories],
    [named(/graded|gradeAdjusted/i), m.watch_search_ngp],
    [named(/verticalSpeed|ascentSpeed|climbRate/i), m.watch_search_vam],
    [groups.includes('lap'), m.watch_search_lap],
    [named(/^(waypoint|end|climb)|remaining/i), m.watch_search_remaining],
    [named(/arrival/i), m.watch_search_arrival],
    [groups.includes('session'), m.watch_search_step],
    [groups.includes('route'), m.watch_search_route],
    [groups.includes('graphic'), m.watch_search_graphic],
    [named(/zone/i), m.watch_search_zones],
    [named(/stride|contact|oscillation/i), m.watch_search_form],
    [named(/^slope/), m.watch_search_terrain],
    [named(/target|goal/i), m.watch_search_target],
    [field === 'paceHeartRate', m.watch_search_drift],
    [groups.includes('weather'), m.watch_search_weather],
    [named(/^precipitation|weatherProfile/), m.watch_search_precipitation],
    [named(/gusts|wind/i), m.watch_search_wind],
    [field === 'windCompass', m.watch_search_wind_direction],
    [named(/temperature|feelsLike/), m.watch_search_temperature],
    [field === 'feelsLike', m.watch_search_feels_like],
  ];
  return words.filter(([applies]) => applies).map(([, text]) => text());
}

/** Without accents and case; signs between words part them */
const wordsOf = (text: string): string[] =>
  text
    .normalize('NFD')
    // Not the marks of Japanese, which make another letter
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[\s:;,()„“"·–-]+/)
    .filter(Boolean);

/** Whether one letter more, less or other, or two swapped, make them equal */
export function isNearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < Math.min(a.length, b.length) - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  const restA = a.slice(start, a.length - end);
  const restB = b.slice(start, b.length - end);
  if (restA.length <= 1 && restB.length <= 1) return true;
  return (
    restA.length === 2 && restB.length === 2 && restA === restB[1] + restB[0]
  );
}

/** How well a word of the query fits a word: 0 is not at all */
function fit(query: string, word: string): number {
  if (query === word) return 4;
  if (word.startsWith(query)) return 3;
  // "zone" in "Pulszone"; two letters would be in too many words
  if (query.length >= 3 && word.includes(query)) return 2;
  return 0;
}

/** A typo, in the whole word or in what is typed of it so far */
const nearFit = (query: string, word: string): number =>
  query.length >= 4 &&
  (isNearly(query, word) || isNearly(query, word.slice(0, query.length)))
    ? 1
    : 0;

const best = (
  query: string,
  words: string[],
  match: (query: string, word: string) => number,
) => Math.max(0, ...words.map((word) => match(query, word)));

/**
 * The fields that fit every word of the query, the best first: by their
 * name, else by the label on the watch, their groups and other words for
 * them. Typos count only when nothing fits otherwise.
 */
export function searchWatchFields(
  query: string,
  fields: WatchField[],
): WatchField[] {
  const asked = wordsOf(query);
  if (asked.length === 0) return fields;
  const entries = fields.map((field, order) => ({
    field,
    order,
    name: wordsOf(watchFieldLabel(field)),
    label: wordsOf(FACE_VALUES[field][0]),
    others: wordsOf(
      [
        ...groupsOf(field).map((group) => WATCH_CATEGORY_LABELS[group]()),
        ...otherWords(field),
      ].join(' '),
    ),
  }));
  const ranked = (match: (query: string, word: string) => number) =>
    entries
      .map((entry) => {
        const scores = asked.map((word) =>
          Math.max(
            best(word, entry.name, match) * 10,
            best(word, entry.label, match) * 6,
            best(word, entry.others, match) * 3,
          ),
        );
        return {
          ...entry,
          score: scores.includes(0)
            ? 0
            : scores.reduce((sum, score) => sum + score, 0),
        };
      })
      .filter(({ score }) => score > 0)
      // Of two that fit as well, the plainer name: "Pace" before "Pace Ø"
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.name.length - b.name.length ||
          a.order - b.order,
      )
      .map(({ field }) => field);
  const exact = ranked(fit);
  return exact.length
    ? exact
    : ranked((word, target) => fit(word, target) || nearFit(word, target));
}
