import { m } from '@/paraglide/messages';

import { PlanPoint } from './plan';

export const waypointName = (number: number): string =>
  m.route_planner_waypoint_number({ number });

/** What a point is called in the list and on the map */
export function pointLabel(
  { name, waypoint }: PlanPoint,
  index: number,
  last: boolean,
  number: number | null,
): string {
  if (waypoint && index > 0 && name.trim()) return name.trim();
  if (index === 0) return m.route_planner_start();
  if (last) return m.route_planner_end();
  return number === null
    ? m.route_planner_point({ number: index + 1 })
    : waypointName(number);
}
