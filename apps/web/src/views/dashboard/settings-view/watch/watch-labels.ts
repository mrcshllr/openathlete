import { m } from '@/paraglide/messages';

import {
  WatchField,
  WatchFieldCategory,
  WatchSport,
  isWatchField,
} from '@openathlete/shared';

export const WATCH_SPORT_LABELS: Record<WatchSport, () => string> = {
  running: () => m.sport_running(),
  trailRunning: () => m.sport_trail_running(),
  skiTouring: () => m.sport_backcountry_ski(),
  nordicClassic: () => m.watch_sport_nordic_classic(),
  nordicSkating: () => m.watch_sport_nordic_skating(),
  roadBike: () => m.watch_sport_road_bike(),
  gravelBike: () => m.sport_gravel_ride(),
  mountainBike: () => m.sport_mountain_bike_ride(),
  hiking: () => m.sport_hiking(),
  mountaineering: () => m.watch_sport_mountaineering(),
};

export const WATCH_CATEGORY_LABELS: Record<WatchFieldCategory, () => string> = {
  graphic: () => m.watch_group_graphic(),
  time: () => m.activity_chart_time(),
  distance: () => m.distance(),
  pace: () => m.pace(),
  speed: () => m.speed(),
  altitude: () => m.altitude(),
  heartRate: () => m.watch_field_heart_rate(),
  power: () => m.power(),
  form: () => m.watch_group_form(),
  lap: () => m.watch_group_lap(),
  session: () => m.ui_interval(),
  route: () => m.watch_group_route(),
  weather: () => m.weather(),
  other: () => m.sport_other(),
};

// As on the watch: every average carries Ø, the live value has the bare name
const average = (field: string) => `${field} Ø`;
const max = (field: string) => m.watch_field_max({ field });
const lap = (field: string) => m.watch_field_lap({ field });
const lastLap = (field: string) => m.watch_field_last_lap({ field });
const waypoint = (field: string) => m.watch_field_waypoint({ field });
const end = (field: string) => m.watch_field_end({ field });
const climb = (field: string) => m.watch_field_climb({ field });
const trend = (field: string) => m.watch_field_trend({ field });
const zoneArc = (field: string) => m.watch_field_zone_arc({ field });
const inTarget = (field: string) => m.watch_field_in_target({ field });
const againstAverage = (field: string) =>
  m.watch_field_against_average({ field });

/** The name, and a value the preview shows; none for a graphic */
const FIELDS: Record<WatchField, [label: () => string, sample?: string]> = {
  time: [() => m.watch_field_time(), '48:12'],
  elapsedTime: [() => m.watch_field_elapsed_time(), '51:40'],
  clock: [() => m.watch_field_clock(), '10:24'],
  distance: [() => m.distance(), '9.36'],
  pace: [() => m.pace(), '5:08'],
  averagePace: [() => average(m.pace()), '5:09'],
  speed: [() => m.speed(), '27.4'],
  averageSpeed: [() => average(m.speed()), '26.1'],
  maxSpeed: [() => max(m.speed()), '48.9'],
  gradeAdjustedPace: [() => m.watch_field_ngp_now(), '4:55'],
  normalizedGradedPace: [() => m.watch_field_ngp_total(), '4:58'],
  heartRate: [() => m.watch_field_heart_rate(), '148'],
  averageHeartRate: [() => average(m.watch_field_heart_rate()), '144'],
  maxHeartRate: [() => max(m.watch_field_heart_rate()), '167'],
  heartRateZone: [() => m.watch_field_heart_rate_zone(), 'Z3'],
  heartRatePercentMax: [() => m.watch_field_heart_rate_percent(), '79'],
  power: [() => m.power(), '262'],
  power3s: [() => `${average(m.power())} 3 s`, '258'],
  averagePower: [() => average(m.power()), '249'],
  normalizedPower: [() => average('NP'), '255'],
  maxPower: [() => max(m.power()), '412'],
  powerZone: [() => m.watch_field_power_zone(), 'Z3'],
  cadence: [() => m.cadence(), '176'],
  averageCadence: [() => average(m.cadence()), '174'],
  strideLength: [() => m.watch_field_stride_length(), '1.12'],
  groundContactTime: [() => m.watch_field_ground_contact(), '238'],
  verticalOscillation: [() => m.watch_field_vertical_oscillation(), '8.4'],
  altitude: [() => m.altitude(), '842'],
  ascent: [() => m.watch_field_ascent(), '214'],
  descent: [() => m.watch_field_descent(), '186'],
  grade: [() => m.slope(), '6'],
  verticalSpeed: [() => 'VAM', '720'],
  averageAscentSpeed: [() => average('VAM'), '684'],
  calories: [() => m.watch_field_calories(), '612'],
  lapNumber: [() => m.watch_field_lap_number(), '10'],
  lapTime: [() => lap(m.activity_chart_time()), '1:51'],
  lapDistance: [() => lap(m.distance()), '0.36'],
  lapPace: [() => lap(average(m.pace())), '5:06'],
  lapSpeed: [() => lap(average(m.speed())), '27.0'],
  lapHeartRate: [() => lap(average(m.watch_field_heart_rate())), '150'],
  lapPower: [() => lap(average(m.power())), '260'],
  lapNormalizedGradedPace: [() => lap(average('NGP')), '4:57'],
  lapAscent: [() => lap(m.watch_field_ascent()), '12'],
  lapAscentSpeed: [() => lap(average('VAM')), '702'],
  lastLapTime: [() => lastLap(m.activity_chart_time()), '5:10'],
  lastLapPace: [() => lastLap(average(m.pace())), '5:10'],
  lastLapSpeed: [() => lastLap(average(m.speed())), '26.8'],
  stepRemaining: [() => m.watch_field_step_remaining(), '1:24'],
  stepTarget: [() => m.watch_field_step_target(), '4:50–5:05'],
  normalizedGradedPaceRolling: [() => m.watch_field_ngp_rolling(), '4:56'],
  lastLapNormalizedGradedPace: [() => lastLap(average('NGP')), '4:59'],
  heartRateZoneArc: [() => zoneArc(m.watch_field_heart_rate())],
  powerZoneArc: [() => zoneArc(m.power())],
  heartRateTrend: [() => trend(m.watch_field_heart_rate())],
  paceTrend: [() => trend(m.watch_field_pace_or_speed())],
  gradedPaceTrend: [() => trend('NGP')],
  powerTrend: [() => trend(m.power())],
  paceAgainstAverage: [() => againstAverage(m.watch_field_pace_or_speed())],
  timeInZones: [() => m.watch_field_time_in_zones()],
  altitudeProfile: [() => m.watch_field_altitude_profile()],
  lapBars: [() => m.watch_field_lap_bars()],
  lapProgress: [() => m.watch_field_lap_progress()],
  gradeSlope: [() => m.watch_field_slope_picture({ field: m.slope() })],
  cadenceBand: [() => againstAverage(m.cadence())],
  stepValue: [() => m.watch_field_step_value(), '312'],
  stepAverage: [() => average(m.watch_field_step_value()), '310'],
  stepNumber: [() => m.watch_field_step_number(), '2/6'],
  waypointDistance: [() => waypoint(m.distance()), '3.42'],
  waypointAscent: [() => waypoint(m.watch_field_ascent()), '286'],
  waypointDescent: [() => waypoint(m.watch_field_descent()), '35'],
  waypointTime: [() => waypoint(m.watch_field_ete()), '38:20'],
  waypointArrival: [() => waypoint(m.watch_field_eta()), '11:02'],
  endDistance: [() => end(m.distance()), '12.8'],
  endAscent: [() => end(m.watch_field_ascent()), '640'],
  endDescent: [() => end(m.watch_field_descent()), '905'],
  endTime: [() => end(m.watch_field_ete()), '1:52:10'],
  endArrival: [() => end(m.watch_field_eta()), '12:16'],
  climbDistance: [() => climb(m.distance()), '1.90'],
  climbAscent: [() => climb(m.watch_field_ascent()), '176'],
  climbGrade: [() => climb(average(m.slope())), '9'],
  climbTime: [() => climb(m.watch_field_ete()), '15:40'],
  slopeHere: [() => m.watch_field_slope_here(), '22'],
  slopeAround: [() => m.watch_field_slope_around(), '34'],
  lapHeartRateBars: [() => m.watch_field_lap_heart_rate_bars()],
  paceTarget: [() => inTarget(m.watch_field_pace_or_speed())],
  kilometerBars: [() => m.watch_field_kilometer_bars()],
  climbRateBars: [() => trend('VAM')],
  routeProgress: [() => m.watch_field_route_progress()],
  routeWaypoints: [() => m.watch_field_route_waypoints()],
  bestPower: [() => m.watch_field_best_power()],
  cadenceTarget: [() => inTarget(m.cadence())],
  lapRace: [() => m.watch_field_lap_race()],
  goalRings: [() => m.watch_field_goal_rings()],
  paceHeartRate: [() => m.watch_field_pace_heart_rate()],
  temperature: [() => m.watch_field_temperature(), '−3°'],
  feelsLike: [() => m.watch_field_feels_like(), '−10°'],
  gusts: [() => m.watch_field_gusts(), '45'],
  precipitationStart: [() => m.watch_field_precipitation_start(), '11:15'],
  precipitationBars: [() => m.watch_field_precipitation_bars()],
  weatherProfile: [() => m.watch_field_weather_profile()],
  windCompass: [() => m.watch_field_wind_compass()],
};

/** What a field shows, where the names alone leave open which one to take */
export const watchFieldExplanation = (
  field: WatchField,
): string | undefined => {
  switch (field) {
    case 'gradeAdjustedPace':
      return m.watch_field_ngp_now_help();
    case 'normalizedGradedPaceRolling':
      return m.watch_field_ngp_rolling_help();
    case 'normalizedGradedPace':
      return m.watch_field_ngp_total_help();
    case 'climbDistance':
    case 'climbAscent':
    case 'climbGrade':
    case 'climbTime':
      return m.watch_field_climb_help();
    case 'bestPower':
      return m.watch_field_best_power_help();
    case 'goalRings':
      return m.watch_field_goal_rings_help();
    case 'paceHeartRate':
      return m.watch_field_pace_heart_rate_help();
    case 'slopeHere':
      return m.watch_field_slope_here_help();
    case 'slopeAround':
      return m.watch_field_slope_around_help();
    case 'temperature':
    case 'feelsLike':
      return m.watch_field_temperature_help();
    case 'weatherProfile':
      return m.watch_field_weather_profile_help();
    case 'windCompass':
      return m.watch_field_wind_compass_help();
    default:
      return undefined;
  }
};

/** A field only a newer watch knows is shown by its raw name */
export const watchFieldLabel = (field: string): string =>
  isWatchField(field) ? FIELDS[field][0]() : field;

export const watchFieldSample = (field: string): string | undefined =>
  isWatchField(field) ? FIELDS[field][1] : '--';

export const lapLabel = (meters: number | null) =>
  meters === null
    ? m.push_status_off()
    : meters >= 1000
      ? `${meters / 1000} km`
      : `${meters} m`;
