import { WatchField, WatchSport } from '@openathlete/shared';

/** What a cell of the watch shows: its own label, figure and unit */
export type FaceValue = [label: string, text: string, unit?: string];

/** Pace (min/km) rather than speed (km/h), as Sport.showsPace on the watch */
export const showsPace = (sport: WatchSport) =>
  !(
    [
      'skiTouring',
      'nordicClassic',
      'nordicSkating',
      'roadBike',
      'gravelBike',
      'mountainBike',
    ] as WatchSport[]
  ).includes(sport);

const PACE = '/km';
const KMH = 'km/h';

/**
 * The words of the watch's display, which speaks German only (`label` in
 * DataField.swift; a test compares them), with the figures of its own
 * editor (MetricsSnapshot.preview). A session's step stands in for the
 * fields that need one.
 */
export const FACE_VALUES: Record<WatchField, FaceValue> = {
  time: ['ZEIT', '45:35'],
  elapsedTime: ['GESAMTZEIT', '46:41'],
  clock: ['UHR', '10:09'],
  distance: ['DISTANZ', '8.42', 'km'],
  pace: ['PACE', '4:50', PACE],
  averagePace: ['PACE Ø', '5:25', PACE],
  speed: ['KM/H', '12.4', KMH],
  averageSpeed: ['KM/H Ø', '11.1', KMH],
  maxSpeed: ['KM/H MAX', '18.4', KMH],
  gradeAdjustedPace: ['NGP AKTUELL', '4:36', PACE],
  normalizedGradedPace: ['NGP Ø GESAMT', '5:02', PACE],
  heartRate: ['PULS', '152', 'bpm'],
  averageHeartRate: ['PULS Ø', '146', 'bpm'],
  maxHeartRate: ['PULS MAX', '171', 'bpm'],
  heartRateZone: ['PULSZONE', 'Z3'],
  heartRatePercentMax: ['PULS % MAX', '82', '%'],
  power: ['WATT', '286', 'W'],
  power3s: ['WATT Ø 3S', '281', 'W'],
  averagePower: ['WATT Ø', '268', 'W'],
  normalizedPower: ['NP Ø', '279', 'W'],
  maxPower: ['WATT MAX', '412', 'W'],
  powerZone: ['WATTZONE', 'Z4'],
  cadence: ['KADENZ', '172', '/min'],
  averageCadence: ['KADENZ Ø', '168', '/min'],
  strideLength: ['SCHRITTLÄNGE', '1.21', 'm'],
  groundContactTime: ['BODENK.', '246', 'ms'],
  verticalOscillation: ['VERT. OSZ.', '8.4', 'cm'],
  altitude: ['HÖHE', '812', 'm'],
  ascent: ['AUFSTIEG', '342', 'm'],
  descent: ['ABSTIEG', '298', 'm'],
  grade: ['STEIGUNG', '6', '%'],
  verticalSpeed: ['VAM', '640', 'm/h'],
  averageAscentSpeed: ['VAM Ø', '590', 'm/h'],
  calories: ['KCAL', '612', 'kcal'],
  lapNumber: ['RUNDE', '9'],
  lapTime: ['R-ZEIT', '4:45'],
  lapDistance: ['R-DISTANZ', '905', 'm'],
  lapPace: ['R-PACE Ø', '5:14', PACE],
  lapSpeed: ['R-KM/H Ø', '11.4', KMH],
  lapHeartRate: ['R-PULS Ø', '151', 'bpm'],
  lapPower: ['R-WATT Ø', '274', 'W'],
  lapNormalizedGradedPace: ['R-NGP Ø', '4:58', PACE],
  lapAscent: ['R-AUFSTIEG', '22', 'm'],
  lapAscentSpeed: ['R-VAM Ø', '610', 'm/h'],
  lastLapTime: ['LR-ZEIT', '5:10'],
  lastLapPace: ['LR-PACE Ø', '5:10', PACE],
  lastLapSpeed: ['LR-KM/H Ø', '11.6', KMH],
  stepRemaining: ['REST', '1:24'],
  stepTarget: ['ZIEL', '309–315', 'W'],
  normalizedGradedPaceRolling: ['NGP Ø LETZTE MIN', '4:47', PACE],
  lastLapNormalizedGradedPace: ['LR-NGP Ø', '4:53', PACE],
  heartRateZoneArc: ['PULS', '152', 'bpm'],
  powerZoneArc: ['WATT', '281', 'W'],
  heartRateTrend: ['PULS', '152', 'bpm'],
  paceTrend: ['PACE', '4:50', PACE],
  gradedPaceTrend: ['NGP', '4:36', PACE],
  powerTrend: ['WATT', '281', 'W'],
  paceAgainstAverage: ['PACE', '4:50', PACE],
  timeInZones: ['ZEIT IN ZONEN', 'Z3'],
  altitudeProfile: ['HÖHE', '812', 'm'],
  lapBars: ['RUNDEN Ø', '5:14', PACE],
  lapProgress: ['RUNDE', '905', 'm'],
  gradeSlope: ['STEIGUNG', '6', '%'],
  cadenceBand: ['KADENZ', '172', '/min'],
  stepValue: ['MESSWERT', '312'],
  stepAverage: ['MESSWERT Ø', '274'],
  stepNumber: ['SCHRITT', '2/6'],
  waypointDistance: ['WP-DISTANZ', '2.35', 'km'],
  waypointAscent: ['WP-AUFSTIEG', '184', 'm'],
  waypointDescent: ['WP-ABSTIEG', '36', 'm'],
  waypointTime: ['WP-ETE', '18:00'],
  waypointArrival: ['WP-ETA', '10:27'],
  endDistance: ['ENDE-DISTANZ', '9.70', 'km'],
  endAscent: ['ENDE-AUFSTIEG', '412', 'm'],
  endDescent: ['ENDE-ABSTIEG', '655', 'm'],
  endTime: ['ENDE-ETE', '1:04:50'],
  endArrival: ['ENDE-ETA', '11:13'],
  climbDistance: ['ANST-DISTANZ', '1.90', 'km'],
  climbAscent: ['ANST-AUFSTIEG', '176', 'm'],
  climbGrade: ['ANST-STEIGUNG Ø', '9', '%'],
  climbTime: ['ANST-ETE', '15:40'],
  slopeHere: ['HANG HIER', '22', '°'],
  slopeAround: ['HANG 50 M', '34', '°'],
};

/** Whose label says the unit already (labelNamesUnit on the watch) */
export const LABEL_NAMES_UNIT: readonly WatchField[] = [
  'speed',
  'averageSpeed',
  'maxSpeed',
  'lapSpeed',
  'lastLapSpeed',
  'power',
  'power3s',
  'averagePower',
  'maxPower',
  'lapPower',
  'heartRatePercentMax',
  'calories',
  'powerZoneArc',
  'powerTrend',
];
