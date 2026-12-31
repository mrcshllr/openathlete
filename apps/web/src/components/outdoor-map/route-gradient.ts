/** Green, yellow, orange and red: under 3 %, up to 6 %, up to 9 %, above */
export const GRADIENT_COLORS = ['#2f9e52', '#e3b505', '#ee7b1c', '#c81e3a'];

/** Metres before and after a point its gradient is measured over */
const WINDOW = 100;
/** Over a few metres any gradient is chance */
const SHORTEST = 30;

export interface GradientPart {
  level: number;
  range: [number, number];
}

/**
 * The stretches of a track by how steeply they climb: descents count as
 * flat. Nothing without the altitudes.
 */
export function gradientParts(
  latlng: number[][],
  altitude: number[] | undefined,
): GradientPart[] {
  if (!altitude || altitude.length !== latlng.length || latlng.length < 2)
    return [];
  const distance: number[] = [0];
  const heights: number[] = [];
  let last = altitude.find(Number.isFinite);
  let fix: number[] | undefined;
  if (last === undefined) return [];
  for (let i = 0; i < latlng.length; i++) {
    const point = latlng[i];
    const metres = distance[i - 1] ?? 0;
    if (Number.isFinite(point?.[0]) && Number.isFinite(point?.[1])) {
      distance[i] = metres + (fix ? metresBetween(fix, point) : 0);
      fix = point;
    } else {
      distance[i] = metres;
    }
    if (Number.isFinite(altitude[i])) last = altitude[i];
    heights[i] = last;
  }

  const parts: GradientPart[] = [];
  let low = 0;
  let high = 0;
  for (let i = 0; i < latlng.length; i++) {
    while (distance[i] - distance[low] > WINDOW) low++;
    while (high < latlng.length - 1 && distance[high] - distance[i] < WINDOW)
      high++;
    const length = distance[high] - distance[low];
    const percent =
      length < SHORTEST ? 0 : ((heights[high] - heights[low]) / length) * 100;
    const level = percent < 3 ? 0 : percent < 6 ? 1 : percent < 9 ? 2 : 3;
    const part = parts[parts.length - 1];
    if (part?.level === level) {
      part.range[1] = i;
    } else {
      // From the point both share, so that no gap opens between the colours
      parts.push({ level, range: [Math.max(0, i - 1), i] });
    }
  }
  return parts;
}

function metresBetween([aLat, aLng]: number[], [bLat, bLng]: number[]) {
  return (
    Math.hypot((bLng - aLng) * Math.cos((aLat * Math.PI) / 180), bLat - aLat) *
    111_195
  );
}
