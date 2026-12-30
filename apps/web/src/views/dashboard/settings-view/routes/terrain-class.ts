import { m } from '@/paraglide/messages';

import { ROUTE_TERRAIN_CLASSES, RouteTerrainClass } from '@openathlete/shared';

/** As the watch and swisstopo's map colour them */
export const TERRAIN_COLORS: Record<RouteTerrainClass, string> = {
  30: '#f7e21e',
  35: '#f68a1e',
  40: '#de1450',
};

export const terrainLabel = (from: RouteTerrainClass) => {
  const next = ROUTE_TERRAIN_CLASSES.find((other) => other > from);
  return next === undefined
    ? m.routes_terrain_from({ from })
    : m.routes_terrain_between({ from, to: next - 1 });
};
