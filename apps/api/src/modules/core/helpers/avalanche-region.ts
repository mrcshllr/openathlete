import { MapBounds } from '@openathlete/shared';

export type Ring = [number, number][];

/** Degrees of latitude the border may move: about 40 m, less than its own error */
const TOLERANCE = 0.0004;

/** Whether a place lies in a region: inside an odd number of its rings */
export function isInRegion(rings: Ring[], x: number, y: number): boolean {
  let inside = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
        inside = !inside;
    }
  return inside;
}

/** Whether a region and a rectangle share ground */
export function regionTouches(rings: Ring[], bbox: MapBounds): boolean {
  const [west, south, east, north] = bbox;
  // Either the border runs through the rectangle, or one lies in the other
  return (
    rings.some((ring) =>
      ring.some((from, i) =>
        crosses(from, ring[(i + 1) % ring.length], [west, south, east, north]),
      ),
    ) || isInRegion(rings, west, south)
  );
}

/** Whether a line between two places touches a rectangle (Liang–Barsky) */
function crosses(
  [ax, ay]: [number, number],
  [bx, by]: [number, number],
  [west, south, east, north]: MapBounds,
): boolean {
  let [start, end] = [0, 1];
  for (const [way, room] of [
    [ax - bx, ax - west],
    [bx - ax, east - ax],
    [ay - by, ay - south],
    [by - ay, north - ay],
  ]) {
    if (way === 0) {
      if (room < 0) return false;
    } else if (way < 0) start = Math.max(start, room / way);
    else end = Math.min(end, room / way);
  }
  return start <= end;
}

/** The border with fewer points (Douglas–Peucker), for the watch */
export function simplifyRing(ring: Ring): Ring {
  if (ring.length < 5) return ring;
  const keep = new Set([0, ring.length - 1]);
  // Closed, the ring begins and ends at one place: split where it is farthest
  const far = farthest(ring, 0, ring.length - 1).index;
  keep.add(far);
  const parts = [
    [0, far],
    [far, ring.length - 1],
  ];
  for (let part = parts.pop(); part; part = parts.pop()) {
    const { index, distance } = farthest(ring, part[0], part[1]);
    if (distance <= TOLERANCE) continue;
    keep.add(index);
    parts.push([part[0], index], [index, part[1]]);
  }
  return ring
    .filter((_, index) => keep.has(index))
    .map(([x, y]) => [round(x), round(y)]);
}

const round = (degrees: number) => Math.round(degrees * 1e5) / 1e5;

function farthest(ring: Ring, from: number, to: number) {
  const [ax, ay] = ring[from];
  // A degree of longitude is shorter
  const narrow = Math.cos((ay * Math.PI) / 180);
  const [dx, dy] = [(ring[to][0] - ax) * narrow, ring[to][1] - ay];
  const length = dx * dx + dy * dy;
  let best = { index: from, distance: 0 };
  for (let index = from + 1; index < to; index++) {
    const [x, y] = [(ring[index][0] - ax) * narrow, ring[index][1] - ay];
    const share = length
      ? Math.min(1, Math.max(0, (x * dx + y * dy) / length))
      : 0;
    const distance = Math.hypot(x - share * dx, y - share * dy);
    if (distance > best.distance) best = { index, distance };
  }
  return best;
}
