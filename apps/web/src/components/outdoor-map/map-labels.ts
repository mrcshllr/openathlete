import { m } from '@/paraglide/messages';

import type { AppMap, AppMapOverlay, MapSport } from '@openathlete/shared';

export const MAP_LABELS: Record<AppMap, () => string> = {
  streets: () => m.app_map_streets(),
  topo: () => m.app_map_topo(),
  official: () => m.app_map_official(),
  summer: () => m.app_map_summer(),
  winter: () => m.app_map_winter(),
  bike: () => m.app_map_bike(),
};

export const OVERLAY_LABELS: Record<AppMapOverlay, () => string> = {
  contours: () => m.map_layer_contours(),
  huts: () => m.map_layer_huts(),
  trails: () => m.map_layer_trails(),
  nordic: () => m.map_layer_nordic(),
  skiTours: () => m.map_layer_ski_tours(),
  slope: () => m.map_layer_slope(),
  avalanche: () => m.watch_map_overlay_avalanche(),
  pistes: () => m.map_layer_pistes(),
  lifts: () => m.map_layer_lifts(),
  cycleRoutes: () => m.map_layer_cycle_routes(),
  mtbRoutes: () => m.map_layer_mtb_routes(),
  gradient: () => m.map_layer_gradient(),
  unpaved: () => m.map_layer_unpaved(),
  cafes: () => m.map_layer_cafes(),
};

/** What the colours of an overlay mean, or what it leaves out */
export const OVERLAY_HINTS: Partial<Record<AppMapOverlay, () => string>> = {
  slope: () => m.map_hint_slope(),
  avalanche: () => m.map_hint_avalanche(),
  skiTours: () => m.map_hint_ski_tours(),
  trails: () => m.map_hint_trails(),
  gradient: () => m.map_hint_gradient(),
};

export const MAP_SPORT_LABELS: Record<MapSport, () => string> = {
  running: () => m.sport_running(),
  trailRunning: () => m.sport_trail_running(),
  hiking: () => m.sport_hiking(),
  roadBike: () => m.watch_sport_road_bike(),
  gravelBike: () => m.sport_gravel_ride(),
  mountainBike: () => m.sport_mountain_bike_ride(),
  skiTouring: () => m.sport_backcountry_ski(),
  nordicSki: () => m.sport_nordic_ski(),
  alpineSki: () => m.sport_alpine_ski(),
  snowshoe: () => m.sport_snowshoe(),
  other: () => m.map_sport_other(),
};
