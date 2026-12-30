import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  MapAreaDto,
  MapAreaListDto,
  UpdateMapAreaDto,
  WatchMapKind,
} from '@openathlete/shared';

import { MapAreaAPI } from './map-area.api';

const LIST = ['MapAreaAPI.list'];
/** How often the server is asked while it cuts a map */
const CUTTING_MS = 3000;
/** And while the watch loads one, or is about to */
const LOADING_MS = 10_000;

export const isOnWatch = ({ status, version, watch }: MapAreaDto) =>
  status === 'READY' && watch?.version === version && watch.progress >= 100;

/** Read again as long as an area has not reached the watch */
export const useMapAreasQuery = () =>
  useQuery({
    queryKey: LIST,
    queryFn: MapAreaAPI.list,
    // The watch may have loaded or changed something since
    staleTime: 0,
    refetchInterval: ({ state }) => {
      const areas = state.data?.areas ?? [];
      if (areas.some(({ status }) => status === 'BUILDING')) return CUTTING_MS;
      return areas.some((area) => area.status === 'READY' && !isOnWatch(area))
        ? LOADING_MS
        : false;
    },
  });

export const useMapCoverageQuery = () =>
  useQuery({
    queryKey: ['MapAreaAPI.coverage'],
    queryFn: MapAreaAPI.coverage,
    staleTime: 60 * 60_000,
    retry: 1,
  });

export const useMapPlacesMutation = () =>
  useMutation({
    mutationFn: ({ q, lang }: { q: string; lang: string }) =>
      MapAreaAPI.places(q, lang),
  });

function useMapAreaMutation<Input, Output>(
  change: (input: Input) => Promise<Output>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: () => queryClient.invalidateQueries({ queryKey: LIST }),
  });
}

export const useCreateMapAreaMutation = () =>
  useMapAreaMutation(MapAreaAPI.create);

export const useUpdateMapAreaMutation = (mapAreaId: number) =>
  useMapAreaMutation((body: UpdateMapAreaDto) =>
    MapAreaAPI.update(mapAreaId, body),
  );

export const useRebuildMapAreaMutation = () =>
  useMapAreaMutation(MapAreaAPI.rebuild);

export const useRemoveMapAreaMutation = () =>
  useMapAreaMutation(MapAreaAPI.remove);

/** Shows the choice at once */
export const useSaveMapKindMutation = (opt?: { onError?: () => void }) => {
  const queryClient = useQueryClient();
  const show = (settings: MapAreaListDto['settings']) =>
    queryClient.setQueryData<MapAreaListDto>(
      LIST,
      (list) => list && { ...list, settings },
    );
  return useMutation({
    mutationFn: MapAreaAPI.saveKind,
    onMutate: async (kind: WatchMapKind) => {
      await queryClient.cancelQueries({ queryKey: LIST });
      show({ kind, changedAt: new Date().toISOString() });
    },
    onSuccess: show,
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: LIST });
      opt?.onError?.();
    },
  });
};
