import {
  WATCH_FIELDS,
  WatchField,
  WatchFieldCategory,
  WatchFieldStyle,
  WatchTrendValue,
  isGraphicWatchField,
  isWatchField,
} from '@openathlete/shared';

export type WatchDisplay = 'number' | 'both' | 'graph';
export type WatchValueKind = 'now' | WatchTrendValue;

/** One quantity as a figure, its averages, and its picture */
interface Quantity {
  now: WatchField;
  lap?: WatchField;
  average?: WatchField;
  picture?: WatchField;
}

/** The first that names a field is its own */
const quantities = (pace: boolean): Quantity[] => [
  {
    now: 'heartRate',
    lap: 'lapHeartRate',
    average: 'averageHeartRate',
    picture: 'heartRateTrend',
  },
  {
    now: 'pace',
    lap: 'lapPace',
    average: 'averagePace',
    // On a bike or skis the watch draws it in km/h
    picture: pace ? 'paceTrend' : undefined,
  },
  {
    now: 'speed',
    lap: 'lapSpeed',
    average: 'averageSpeed',
    picture: pace ? undefined : 'paceTrend',
  },
  {
    now: 'gradeAdjustedPace',
    lap: 'lapNormalizedGradedPace',
    average: 'normalizedGradedPace',
    picture: 'gradedPaceTrend',
  },
  {
    now: 'power3s',
    lap: 'lapPower',
    average: 'averagePower',
    picture: 'powerTrend',
  },
  {
    now: 'verticalSpeed',
    lap: 'lapAscentSpeed',
    average: 'averageAscentSpeed',
    picture: 'climbRateBars',
  },
  { now: 'cadence', average: 'averageCadence', picture: 'cadenceBand' },
  { now: 'altitude', picture: 'altitudeProfile' },
  { now: 'grade', picture: 'gradeSlope' },
  { now: 'lapDistance', picture: 'lapProgress' },
  { now: 'waypointDistance', picture: 'routeWaypoints' },
  { now: 'endAscent', picture: 'routeProgress' },
  // More pictures of the same: the plain figure leads to the first
  { now: 'heartRate', picture: 'heartRateZoneArc' },
  { now: 'power3s', picture: 'powerZoneArc' },
  { now: 'lapHeartRate', picture: 'lapHeartRateBars' },
  { now: 'cadence', picture: 'cadenceTarget' },
  { now: pace ? 'pace' : 'speed', picture: 'paceAgainstAverage' },
  { now: pace ? 'pace' : 'speed', picture: 'paceTarget' },
  { now: pace ? 'lapPace' : 'lapSpeed', picture: 'lapBars' },
];

const TRENDS: readonly string[] = [
  'heartRateTrend',
  'paceTrend',
  'gradedPaceTrend',
  'powerTrend',
];
export const isTrend = (field: string) => TRENDS.includes(field);

const quantityOf = (field: string, pace: boolean) =>
  quantities(pace).find((quantity) =>
    (Object.values(quantity) as string[]).includes(field),
  );

/** Which of its forms a field has now, and what each would be */
export function displays(
  field: string,
  look: WatchFieldStyle | null,
  pace: boolean,
): { current: WatchDisplay; fields: Partial<Record<WatchDisplay, string>> } {
  const quantity = quantityOf(field, pace);
  const graphic = isGraphicWatchField(field);
  const picture = graphic ? field : quantity?.picture;
  // The figure over a trend can be an average already
  const kind =
    look?.value === 'lap' || look?.value === 'average' ? look.value : 'now';
  const figure = graphic
    ? quantity && (quantity[isTrend(field) ? kind : 'now'] ?? quantity.now)
    : field;
  return {
    current: !graphic ? 'number' : look?.display === 'graph' ? 'graph' : 'both',
    fields: {
      ...(figure && { number: figure }),
      ...(picture && { both: picture, graph: picture }),
    },
  };
}

/** The value of now, of the lap and of the whole recording, where all exist */
export function valueKinds(
  field: string,
  look: WatchFieldStyle | null,
  pace: boolean,
): { current: WatchValueKind; fields: Record<WatchValueKind, string> } | null {
  const quantity = quantityOf(field, pace);
  if (!quantity?.lap || !quantity.average) return null;
  const { now, lap, average } = quantity;
  if (isTrend(field))
    return {
      current:
        look?.value === 'lap' || look?.value === 'average' ? look.value : 'now',
      fields: { now, lap, average },
    };
  if (isGraphicWatchField(field)) return null;
  return {
    current: field === lap ? 'lap' : field === average ? 'average' : 'now',
    // "Watts" and "watts Ø 3 s" are both the value of now
    fields: { now, lap, average },
  };
}

const groupsOf = (field: string): readonly WatchFieldCategory[] =>
  isWatchField(field) ? WATCH_FIELDS[field] : [];

export const hasZones = (field: string) =>
  groupsOf(field).some((group) => group === 'heartRate' || group === 'power');

/** What the target of a field, or of its line, is a range of */
export function targetOf(
  field: string,
  look: WatchFieldStyle | null,
): 'pace' | 'heartRate' | 'cadence' | null {
  if (field === 'cadenceTarget') return 'cadence';
  if (field === 'paceTarget') return 'pace';
  if (look?.line !== 'target') return null;
  if (field === 'heartRateTrend') return 'heartRate';
  return field === 'paceTrend' || field === 'gradedPaceTrend' ? 'pace' : null;
}
