import { WatchField } from '@openathlete/shared';

import { FaceStyle } from './watch-face-layout';

/*
 * The samples of the pictures in GraphicPictures.swift, those of MetricsSnapshot.preview: change both together.
 */
export const COLOURS = {
  heartRate: '#ff6b66',
  pace: '#4fc2f0',
  climb: '#5ed48a',
  power: '#c79cff',
  time: '#ffd140',
  target: '#0a8047',
  slow: '#d18f00',
  snow: '#63d1ff',
  accent: '#17a1d9',
  track: '#333',
  caption: '#ccc',
};

export const AVERAGE_SPEED = 3.08;
export const LAP_HEART_RATES = [141, 146, 150, 139, 157, 151];
export const HEART_RATE_ZONES = [120, 137, 155, 168];
export const KILOMETERS = [334, 329, 319, 313, 331, 322, 336, 316];
export const CLIMB_RATES = [420, 510, 640, 700, 660, 590, 610, 720, 680, 640];
export const AVERAGE_CLIMB_RATE = 590;
export const ROUTE = {
  total: 14_000,
  ascent: 754,
  done: 4300,
  marks: [3100, 6650, 10_200],
  next: { name: 'Hütte', distance: 2350, arrival: '10:27' },
  line: Array.from({ length: 61 }, (_, i) => {
    const x = i / 60;
    return (
      720 +
      250 * x +
      110 * Math.sin(x * 9) * (1 - x * 0.4) +
      50 * Math.sin(x * 21)
    );
  }),
};
/** Snow in an hour, and on the last third of the route (WeatherStatus.preview) */
export const WEATHER = {
  quarters: [0, 0, 0, 0, 0.2, 0.4, 0.6, 0.7],
  first: '10:15',
  begins: '11:15',
  last: '12:00',
  zone: [8800, 14_000],
  freezing: 860,
  gusts: 45,
  wind: 28,
  /** Degrees to the right of the way ahead */
  windFrom: 45,
  windWords: 'von rechts vorn',
};
export const CLIMBED = ROUTE.ascent - 412;
export const BEST_POWER = [
  { name: '5 s', watts: 412, record: 498 },
  { name: '1 min', watts: 341, record: 352 },
  { name: '5 min', watts: 301, record: 296 },
  { name: '20 min', watts: 268, record: 276 },
];
export const GOALS = [
  { colour: COLOURS.accent, share: 8420 / 12_000, words: '8.4 / 12.0 km' },
  { colour: COLOURS.time, share: 2735 / 4500, words: '45 / 75 min' },
  { colour: COLOURS.climb, share: 342 / 800, words: '342 / 800 hm' },
];
export const LANES = [
  { name: 'Runde 9', metres: 905, colour: COLOURS.accent },
  { name: 'Runde 8, gleiche Zeit', metres: 882, colour: '#787878' },
];
export const LAP_LENGTH = 1000;

/** A sample of the last hour or the whole recording (GraphicHistory.preview) */
export const history = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const x = i / (count - 1);
    const speed = 3.5 + 0.2 * Math.sin(x * 12) - 0.05 * x;
    return {
      heartRate:
        112 +
        40 * x +
        9 * Math.sin(x * 13) * (1 - x) -
        14 * Math.exp(-(((x - 0.62) / 0.07) ** 2)),
      speed,
      gradedSpeed: speed + 0.17,
      power: 281 + 24 * Math.sin((x - 1) * 14),
    };
  });

/** The words over the picture where it leads (leadingName, leadingNote) */
export function graphicHeader(
  field: WatchField,
  style: FaceStyle,
): [name: string, note: string] | undefined {
  switch (field) {
    case 'lapRace':
      return ['GEGEN RUNDE 8', '+23 m'];
    case 'kilometerBars':
      return ['KM GEGEN Ø', '9 s schneller'];
    case 'climbRateBars':
      return ['VAM 640', `Ø ${AVERAGE_CLIMB_RATE} m/h`];
    case 'routeProgress':
      return [`${CLIMBED} m`, `von ${ROUTE.ascent} m`];
    case 'routeWaypoints':
      return ['ROUTE', '4.3 von 14.0 km'];
    case 'bestPower':
      return ['BESTE WATT', 'zur Bestmarke'];
    case 'paceTarget':
      return [style.pace ? 'PACE 4:50' : 'KM/H 12.4', 'im Ziel'];
    case 'cadenceTarget':
      return ['KADENZ 172', 'im Ziel'];
    case 'precipitationBars':
      return ['NIEDERSCHLAG', `ab ${WEATHER.begins}`];
    case 'weatherProfile':
      return ['Gipfel 11:20 −8°, 65 km/h', ''];
    default:
      return undefined;
  }
}
