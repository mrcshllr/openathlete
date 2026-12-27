import client, { routes } from '@/utils/axios';

import {
  BuildRouteMapDto,
  RouteDto,
  RouteMapDto,
  RouteSummaryDto,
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
