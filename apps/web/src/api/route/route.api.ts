import client, { routes } from '@/utils/axios';

import {
  BuildRouteMapDto,
  RouteDto,
  RouteLegDto,
  RouteLegQuery,
  RouteMapDto,
  RoutePlannerDto,
  RouteSummaryDto,
  RouteTerrainDto,
  SavePlannedRouteDto,
  UpdateRouteDto,
} from '@openathlete/shared';

export class RouteAPI {
  static async list(): Promise<RouteSummaryDto[]> {
    const res = await client.get<RouteSummaryDto[]>(routes.route.list);
    return res.data;
  }

  /** The route with its line */
  static async get(routeId: number): Promise<RouteDto> {
    const res = await client.get<RouteDto>(routes.route.route(routeId));
    return res.data;
  }

  /** How steep the ground is beside it */
  static async terrain(routeId: number): Promise<RouteTerrainDto> {
    const res = await client.get<RouteTerrainDto>(
      routes.route.terrain(routeId),
    );
    return res.data;
  }

  /** A GPX track or route as a route to follow */
  static async create(file: File): Promise<RouteDto> {
    const body = new FormData();
    body.append('file', file);
    const res = await client.post<RouteDto>(routes.route.list, body);
    return res.data;
  }

  static async update(
    routeId: number,
    body: UpdateRouteDto,
  ): Promise<RouteDto> {
    const res = await client.patch<RouteDto>(routes.route.route(routeId), body);
    return res.data;
  }

  static async remove(routeId: number): Promise<void> {
    await client.delete(routes.route.route(routeId));
  }

  static async planner(): Promise<RoutePlannerDto> {
    const res = await client.get<RoutePlannerDto>(routes.route.planner);
    return res.data;
  }

  /** The way between two points of a plan */
  static async leg(body: RouteLegQuery): Promise<RouteLegDto> {
    const res = await client.post<RouteLegDto>(routes.route.leg, body);
    return res.data;
  }

  /** A new route from a plan, or another line for the route `routeId` */
  static async savePlanned(
    routeId: number | null,
    body: SavePlannedRouteDto,
  ): Promise<RouteDto> {
    const res =
      routeId === null
        ? await client.post<RouteDto>(routes.route.createPlanned, body)
        : await client.put<RouteDto>(routes.route.updatePlanned(routeId), body);
    return res.data;
  }

  /** Starts the building of the offline map, which goes on on the server */
  static async buildMap(
    routeId: number,
    body: BuildRouteMapDto,
  ): Promise<RouteMapDto> {
    const res = await client.put<RouteMapDto>(routes.route.map(routeId), body);
    return res.data;
  }

  static async removeMap(routeId: number): Promise<void> {
    await client.delete(routes.route.map(routeId));
  }
}
