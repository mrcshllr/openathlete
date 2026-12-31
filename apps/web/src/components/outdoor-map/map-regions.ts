import { type LatLngPair, RegionShape } from '@openathlete/shared';

/** Where the official maps reach: outlines in region-outlines.json */
export const MAP_REGIONS = [
  'bavaria',
  'tyrol',
  'austria',
  'switzerland',
  'southTyrol',
  'france',
] as const;
export type MapRegion = (typeof MAP_REGIONS)[number];

let shapes: Promise<Map<MapRegion, RegionShape>> | undefined;

/** Loaded once an official map is asked for */
export function loadRegions(): Promise<Map<MapRegion, RegionShape>> {
  shapes ??= import('./region-outlines.json')
    .then(
      ({ default: outlines }) =>
        new Map(
          MAP_REGIONS.map((region) => [
            region,
            new RegionShape(outlines[region]),
          ]),
        ),
    )
    .catch((error: unknown) => {
      shapes = undefined;
      throw error;
    });
  return shapes;
}

/** The first region the track lies in: Tyrol has a finer map than Austria */
export function regionOf(
  regions: Map<MapRegion, RegionShape>,
  track: LatLngPair[],
): MapRegion | null {
  return (
    MAP_REGIONS.find((region) => regions.get(region)?.covers(track)) ?? null
  );
}
