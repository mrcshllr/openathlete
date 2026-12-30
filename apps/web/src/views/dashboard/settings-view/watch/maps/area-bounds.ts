import { MAX_MAP_AREA_KM, MapBounds, mapBoundsSize } from '@openathlete/shared';

/** Smaller is no use: a tile alone is 1.6 km wide */
const MIN_KM = 2;
export const FIRST_AREA_KM = 20;

const DEGREE_KM = 111.3195;
const longitudeKm = (latitude: number) =>
  DEGREE_KM * Math.cos((latitude * Math.PI) / 180);

export type Position = [latitude: number, longitude: number];

export const centerOf = ([west, south, east, north]: MapBounds): Position => [
  (south + north) / 2,
  (west + east) / 2,
];

/** A rectangle of that size around a point */
export function boundsAround(
  [latitude, longitude]: Position,
  { width, height }: { width: number; height: number } = {
    width: FIRST_AREA_KM,
    height: FIRST_AREA_KM,
  },
): MapBounds {
  const lat = height / DEGREE_KM / 2;
  const lon = width / longitudeKm(latitude) / 2;
  return [longitude - lon, latitude - lat, longitude + lon, latitude + lat];
}

export const moveBounds = (bounds: MapBounds, to: Position): MapBounds =>
  boundsAround(to, mapBoundsSize(bounds));

/** Clockwise from the north west */
export const CORNERS = [0, 1, 2, 3] as const;
export type Corner = (typeof CORNERS)[number];

export const cornerOf = (
  [west, south, east, north]: MapBounds,
  corner: Corner,
): Position => [
  corner < 2 ? north : south,
  corner === 0 || corner === 3 ? west : east,
];

/** Drags one corner, the opposite one stays; as far as a size is allowed */
export function dragCorner(
  bounds: MapBounds,
  corner: Corner,
  [latitude, longitude]: Position,
): MapBounds {
  const [west, south, east, north] = bounds;
  const within = (km: number) =>
    Math.min(MAX_MAP_AREA_KM, Math.max(MIN_KM, km));
  const height =
    within((corner < 2 ? latitude - south : north - latitude) * DEGREE_KM) /
    DEGREE_KM;
  const [bottom, top] =
    corner < 2 ? [south, south + height] : [north - height, north];
  const isWest = corner === 0 || corner === 3;
  const scale = longitudeKm((bottom + top) / 2);
  const width =
    within((isWest ? east - longitude : longitude - west) * scale) / scale;
  return isWest
    ? [east - width, bottom, east, top]
    : [west, bottom, west + width, top];
}
