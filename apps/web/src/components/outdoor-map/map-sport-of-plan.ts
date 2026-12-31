import type { MapSport, RoutePlanProfile } from '@openathlete/shared';

const SPORTS: Record<RoutePlanProfile, MapSport> = {
  HIKING: 'hiking',
  MTB: 'mountainBike',
  BIKE: 'gravelBike',
  ROAD: 'roadBike',
};

/** An imported route says nothing about its sport: most are for the mountains */
export const mapSportOfPlan = (
  profile: RoutePlanProfile | undefined,
): MapSport => (profile ? SPORTS[profile] : 'hiking');
