export type LatLngPair = readonly [number, number];

/**
 * A country or state. Its outline is a list of rings, each with
 * `longitude,latitude` pairs, as text or numbers; outer lines and holes share the list, as only
 * crossings count.
 */
export class RegionShape {
  private readonly rings: [number, number][][];
  private readonly west: number;
  private readonly east: number;
  private readonly south: number;
  private readonly north: number;

  constructor(outline: (string | [number, number][])[]) {
    this.rings = outline.map((ring) =>
      typeof ring === 'string'
        ? ring
            .split(' ')
            .map((pair) => pair.split(',').map(Number) as [number, number])
        : ring,
    );
    const points = this.rings.flat();
    this.west = Math.min(...points.map(([lng]) => lng));
    this.east = Math.max(...points.map(([lng]) => lng));
    this.south = Math.min(...points.map(([, lat]) => lat));
    this.north = Math.max(...points.map(([, lat]) => lat));
  }

  contains([lat, lng]: LatLngPair): boolean {
    if (
      lat < this.south ||
      lat > this.north ||
      lng < this.west ||
      lng > this.east
    )
      return false;
    let inside = false;
    for (const ring of this.rings) {
      let [previousLng, previousLat] = ring[ring.length - 1];
      for (const [pointLng, pointLat] of ring) {
        if (
          pointLat > lat !== previousLat > lat &&
          lng <
            ((previousLng - pointLng) * (lat - pointLat)) /
              (previousLat - pointLat) +
              pointLng
        )
          inside = !inside;
        previousLng = pointLng;
        previousLat = pointLat;
      }
    }
    return inside;
  }

  /** A track may cross the border for a bit, as on a ridge along it */
  covers(track: LatLngPair[]): boolean {
    if (!track.length) return false;
    const step = Math.max(1, Math.floor(track.length / 50));
    const sample = track.filter((_, index) => index % step === 0);
    const inside = sample.filter((point) => this.contains(point)).length;
    return inside >= sample.length * 0.9;
  }
  /** Whether a box reaches into it: west, south, east, north */
  touches([west, south, east, north]: readonly [
    number,
    number,
    number,
    number,
  ]): boolean {
    if (
      west > this.east ||
      east < this.west ||
      south > this.north ||
      north < this.south
    )
      return false;
    // A border across the box leaves a corner on its inner side, else one of
    // its points lies in the box
    return (
      this.contains([south, west]) ||
      this.contains([south, east]) ||
      this.contains([north, west]) ||
      this.contains([north, east]) ||
      this.rings.some((ring) =>
        ring.some(
          ([lng, lat]) =>
            lng >= west && lng <= east && lat >= south && lat <= north,
        ),
      )
    );
  }
}
