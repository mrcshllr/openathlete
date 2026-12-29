import {
  MAX_ROUTE_PLAN_POINTS,
  PlannedLinePoint,
  RouteDto,
  RouteLegDto,
  RouteLegQuery,
  RoutePlanProfile,
  SavePlannedRouteDto,
} from '@openathlete/shared';

/** A point set on the map */
export interface PlanPoint {
  id: string;
  latlng: [number, number];
  /** Whether the way to it is drawn straight */
  straight: boolean;
  /**
   * Whether the watch counts to it and starts laps there. Any other point
   * only leads the line where the snapping would not.
   */
  waypoint: boolean;
  /** Of a waypoint; empty while it goes by its number */
  name: string;
  lap: boolean;
}

/** What is drawn; `profile` applies to all of it */
export interface Plan {
  name: string;
  profile: RoutePlanProfile;
  points: PlanPoint[];
}

export const EMPTY_PLAN: Plan = { name: '', profile: 'HIKING', points: [] };

let lastId = 0;
export const planPoint = (
  latlng: [number, number],
  more: Partial<Omit<PlanPoint, 'id' | 'latlng'>> = {},
): PlanPoint => ({
  id: `${Date.now().toString(36)}-${++lastId}`,
  // About 10 cm: as exact as the server asks, so a leg is asked for once
  latlng: [
    Math.round(latlng[0] * 1e6) / 1e6,
    Math.round(latlng[1] * 1e6) / 1e6,
  ],
  straight: false,
  waypoint: false,
  name: '',
  lap: true,
  ...more,
});

/** The ways to ask the server for: one less than points */
export const planLegs = ({ profile, points }: Plan): RouteLegQuery[] =>
  points.slice(1).map((point, index) => ({
    profile,
    from: points[index].latlng,
    to: point.latlng,
    straight: point.straight,
  }));

/** Back to the start on the same ways, or null when that is too many points */
export function outAndBack(points: PlanPoint[]): PlanPoint[] | null {
  if (points.length < 2 || points.length * 2 - 1 > MAX_ROUTE_PLAN_POINTS)
    return null;
  const back = points
    .slice(0, -1)
    .map((point, index) =>
      // The way back to a point is the one that led to the next
      planPoint(point.latlng, { straight: points[index + 1].straight }),
    )
    .reverse();
  return [...points, ...back];
}

/** Back to the start on the shortest way */
export function closeLoop(points: PlanPoint[]): PlanPoint[] | null {
  if (points.length < 2 || points.length >= MAX_ROUTE_PLAN_POINTS) return null;
  return [...points, planPoint(points[0].latlng)];
}

/** Without a point: the way to the next one starts at the one before */
export const withoutPoint = (points: PlanPoint[], id: string): PlanPoint[] =>
  points.filter((point) => point.id !== id);

/** Puts a point on a leg, both halves drawn as the leg was */
export function splitLeg(
  points: PlanPoint[],
  leg: number,
  latlng: [number, number],
): PlanPoint[] {
  const next = points[leg + 1];
  if (!next || points.length >= MAX_ROUTE_PLAN_POINTS) return points;
  return [
    ...points.slice(0, leg + 1),
    planPoint(latlng, { straight: next.straight }),
    ...points.slice(leg + 1),
  ];
}

/** The legs as one line, and where in it each point lies */
export function joinLegs(legs: RouteLegDto[]): {
  line: PlannedLinePoint[];
  indexes: number[];
} {
  const line: PlannedLinePoint[] = [];
  const indexes = [0];
  for (const leg of legs) {
    for (const point of leg.line) {
      const before = line[line.length - 1];
      if (before && before[0] === point[0] && before[1] === point[1]) {
        // The end of a straight leg may lack the altitude the next one knows
        if (before[2] === null) line[line.length - 1] = point;
        continue;
      }
      line.push(point);
    }
    indexes.push(line.length - 1);
  }
  return { line, indexes };
}

/** How a waypoint without a name of its own is called */
export type WaypointName = (number: number) => string;

/**
 * The number of each waypoint along the route, as the watch shows it, null
 * for every other point. The start and the end have none: the watch knows
 * them anyway.
 */
export function waypointNumbers(points: PlanPoint[]): (number | null)[] {
  let number = 0;
  return points.map(({ waypoint }, index) =>
    waypoint && index > 0 && index < points.length - 1 ? ++number : null,
  );
}

export function planToSave(
  { profile, points }: Plan,
  name: string,
  { line, indexes }: ReturnType<typeof joinLegs>,
  waypointName: WaypointName,
): SavePlannedRouteDto {
  const numbers = waypointNumbers(points);
  return {
    name,
    profile,
    line,
    points: points.map((point, index) => {
      const number = numbers[index];
      return {
        latlng: point.latlng,
        straight: point.straight,
        index: indexes[index],
        waypoint:
          number === null
            ? null
            : {
                name: (point.name.trim() || waypointName(number)).slice(0, 60),
                lap: point.lap,
              },
      };
    }),
  };
}

/** Two places on the route closer than this are the same, in metres */
const SAME_PLACE_M = 1;

/**
 * A saved route to go on with. Its waypoints belong to the points they were
 * set at; one that was added by its distance becomes a point on the line.
 * Null for an imported route: it has no points to move.
 */
export function planOfRoute(
  route: RouteDto,
  waypointName: WaypointName,
): Plan | null {
  if (!route.plan) return null;
  const { profile, plan } = route;
  const points = plan.points.map((point) => ({
    distance: point.distance,
    point: planPoint(point.latlng, { straight: point.straight }),
  }));
  for (const [index, waypoint] of route.waypoints.entries()) {
    const { lap, distance } = waypoint;
    // Called by its number: it takes another one when the order changes
    const name = waypoint.name === waypointName(index + 1) ? '' : waypoint.name;
    const own = points.find(
      (other, position) =>
        position > 0 &&
        !other.point.waypoint &&
        Math.abs(other.distance - distance) < SAME_PLACE_M,
    );
    if (own) {
      Object.assign(own.point, { waypoint: true, name, lap });
      continue;
    }
    const next = points.findIndex((other) => other.distance > distance);
    const sample = profile.distance.findIndex((metres) => metres >= distance);
    if (next < 1 || sample < 0) continue;
    points.splice(next, 0, {
      distance,
      point: planPoint(profile.latlng[sample], {
        waypoint: true,
        name,
        lap,
        straight: points[next].point.straight,
      }),
    });
  }
  return {
    name: route.name,
    profile: plan.profile,
    points: points.map(({ point }) => point),
  };
}

const DRAFT = 'openathlete-route-draft';

interface Draft {
  /** The route being changed, and the state it had */
  key: string;
  plan: Plan;
}

/** A drawing not saved yet outlives the page: a phone drops it at will */
export function readDraft(key: string): Plan | null {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as Draft;
    if (draft?.key !== key || !Array.isArray(draft.plan?.points)) return null;
    return {
      ...draft.plan,
      // Drawn before waypoints were a kind of their own: a name made them
      points: draft.plan.points.map((point) => ({
        ...point,
        waypoint: point.waypoint ?? Boolean(point.name.trim()),
      })),
    };
  } catch {
    return null;
  }
}

export function writeDraft(key: string, plan: Plan | null): void {
  try {
    if (plan) localStorage.setItem(DRAFT, JSON.stringify({ key, plan }));
    else localStorage.removeItem(DRAFT);
  } catch {
    // Storage refused or full: the drawing lives as long as the page
  }
}
