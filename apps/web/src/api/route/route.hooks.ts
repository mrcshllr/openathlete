import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { isAxiosError } from 'axios';

import {
  BuildRouteMapDto,
  RouteLegQuery,
  RouteSummaryDto,
  SavePlannedRouteDto,
  UpdateRouteDto,
} from '@openathlete/shared';

import { RouteAPI } from './route.api';

const LIST = ['RouteAPI.list'];
const routeKey = (routeId: number) => ['RouteAPI.get', routeId];
/** How often the progress of a map is read while it is built */
const PROGRESS_MS = 3000;

/** The list carries the maps: read again while one of them is built */
export const useRoutesQuery = () =>
  useQuery({
    queryKey: LIST,
    queryFn: RouteAPI.list,
    refetchInterval: ({ state }) =>
      state.data?.some(({ map }) => map?.status === 'BUILDING')
        ? PROGRESS_MS
        : false,
  });

export const useRouteQuery = (routeId: number, enabled = true) =>
  useQuery({
    queryKey: routeKey(routeId),
    queryFn: () => RouteAPI.get(routeId),
    enabled,
  });

/** Of one line of the route: drawn anew, it is asked for again */
export const useRouteTerrainQuery = (
  { routeId, updatedAt }: Pick<RouteSummaryDto, 'routeId' | 'updatedAt'>,
  enabled: boolean,
) =>
  useQuery({
    queryKey: ['RouteAPI.terrain', routeId, updatedAt],
    queryFn: () => RouteAPI.terrain(routeId),
    enabled,
    staleTime: Infinity,
    retry: false,
  });

/** Whether this server can plan routes; one older than the planner cannot */
export const useRoutePlannerQuery = () =>
  useQuery({
    queryKey: ['RouteAPI.planner'],
    queryFn: RouteAPI.planner,
    retry: false,
  });

/**
 * The ways of a plan, one by one: moving a point asks for the two beside it
 * only, and undoing asks for none.
 */
export const useRouteLegQueries = (legs: RouteLegQuery[]) =>
  useQueries({
    queries: legs.map((leg) => ({
      queryKey: ['RouteAPI.leg', leg],
      queryFn: () => RouteAPI.leg(leg),
      staleTime: Infinity,
      // The server's refusals (no path there) stay what they are
      retry: (failures: number, error: Error) =>
        failures < 1 && !(isAxiosError(error) && error.response),
    })),
  });

/** Each change shows in the list and, for one route, in its details */
function useRouteMutation<Input, Output>(
  change: (input: Input) => Promise<Output>,
  routeId?: number,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: async () => {
      // Also what is not on screen: the planner and an activity save a route
      // and lead to the list, which does not ask again when it opens
      const refetchType = 'all';
      if (routeId !== undefined)
        void queryClient.invalidateQueries({
          queryKey: routeKey(routeId),
          refetchType,
        });
      await queryClient.invalidateQueries({ queryKey: LIST, refetchType });
    },
  });
}

export const useCreateRouteMutation = () => useRouteMutation(RouteAPI.create);

export const useUpdateRouteMutation = (routeId: number) =>
  useRouteMutation(
    (body: UpdateRouteDto) => RouteAPI.update(routeId, body),
    routeId,
  );

export const useSavePlannedRouteMutation = (routeId: number | null) => {
  const queryClient = useQueryClient();
  return useRouteMutation(async (body: SavePlannedRouteDto) => {
    const route = await RouteAPI.savePlanned(routeId, body);
    // At once: opened again right away, the planner must not start from the
    // line before
    queryClient.setQueryData(routeKey(route.routeId), route);
    return route;
  });
};

export const useRemoveRouteMutation = () => useRouteMutation(RouteAPI.remove);

export const useBuildRouteMapMutation = (routeId: number) =>
  useRouteMutation((body: BuildRouteMapDto) =>
    RouteAPI.buildMap(routeId, body),
  );

export const useRemoveRouteMapMutation = (routeId: number) =>
  useRouteMutation(() => RouteAPI.removeMap(routeId));
