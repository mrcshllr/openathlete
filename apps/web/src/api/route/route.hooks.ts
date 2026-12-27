import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { BuildRouteMapDto, UpdateRouteDto } from '@openathlete/shared';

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

export const useRouteQuery = (routeId: number) =>
  useQuery({
    queryKey: routeKey(routeId),
    queryFn: () => RouteAPI.get(routeId),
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
      if (routeId !== undefined)
        void queryClient.invalidateQueries({ queryKey: routeKey(routeId) });
      await queryClient.invalidateQueries({ queryKey: LIST });
    },
  });
}

export const useCreateRouteMutation = () => useRouteMutation(RouteAPI.create);

export const useUpdateRouteMutation = (routeId: number) =>
  useRouteMutation(
    (body: UpdateRouteDto) => RouteAPI.update(routeId, body),
    routeId,
  );

export const useRemoveRouteMutation = () => useRouteMutation(RouteAPI.remove);

export const useBuildRouteMapMutation = (routeId: number) =>
  useRouteMutation((body: BuildRouteMapDto) =>
    RouteAPI.buildMap(routeId, body),
  );

export const useRemoveRouteMapMutation = (routeId: number) =>
  useRouteMutation(() => RouteAPI.removeMap(routeId));
