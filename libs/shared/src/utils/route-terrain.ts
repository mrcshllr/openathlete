/**
 * The steepness that matters is that of the slope around, not only of the
 * track: metres to each side of the route that are looked at
 */
export const ROUTE_TERRAIN_REACH = 30;

/** Degrees from which each class of steep ground begins */
export const ROUTE_TERRAIN_CLASSES = [30, 35, 40] as const;
export type RouteTerrainClass = (typeof ROUTE_TERRAIN_CLASSES)[number];

export interface RouteTerrainSummary {
  /** Metres of the route beside ground of each class */
  metres: Record<RouteTerrainClass, number>;
  /** Metres without height data */
  unknown: number;
  /** Degrees; null when nothing is known */
  steepest: number | null;
  /** The stretches of one class, first and last sample */
  stretches: { from: RouteTerrainClass; range: [number, number] }[];
}

export function routeTerrainClass(
  steepness: number | null,
): RouteTerrainClass | null {
  if (steepness === null) return null;
  // As it is shown, in whole degrees below: 34.9 is not yet 35
  return ROUTE_TERRAIN_CLASSES.findLast((from) => steepness >= from) ?? null;
}

/**
 * What a route leads past, from the steepness at each of its samples. A sample
 * stands for half the way to each of its neighbours.
 */
export function summarizeRouteTerrain(
  distance: readonly number[],
  steepness: readonly (number | null)[],
): RouteTerrainSummary {
  const summary: RouteTerrainSummary = {
    metres: { 30: 0, 35: 0, 40: 0 },
    unknown: 0,
    steepest: null,
    stretches: [],
  };
  const last = Math.min(distance.length, steepness.length) - 1;
  let before: RouteTerrainClass | null = null;
  for (let i = 0; i <= last; i++) {
    const metres =
      (distance[Math.min(last, i + 1)] - distance[Math.max(0, i - 1)]) / 2;
    const value = steepness[i];
    const from = routeTerrainClass(value);
    if (value === null) summary.unknown += metres;
    else summary.steepest = Math.max(summary.steepest ?? 0, value);
    if (from !== null) {
      summary.metres[from] += metres;
      if (from === before) summary.stretches.at(-1)!.range[1] = i;
      else summary.stretches.push({ from, range: [i, i] });
    }
    before = from;
  }
  return summary;
}
