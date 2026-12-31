import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  WatchSettingsResponse,
  WatchSportSettingsEntry,
} from '@openathlete/shared';

import { WatchAPI } from './watch.api';
import { watchKeys } from './watch.keys';

/** Always the server's: the watch may have changed them since */
export const useWatchSettingsQuery = () =>
  useQuery({
    queryKey: [watchKeys.getSettings],
    queryFn: WatchAPI.getSettings,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });

const withEntry = (
  current: WatchSettingsResponse | undefined,
  entry: WatchSportSettingsEntry,
): WatchSettingsResponse => ({
  sports: [
    ...(current?.sports ?? []).filter(({ sport }) => sport !== entry.sport),
    entry,
  ],
});

/**
 * Shows a change at once and saves it. The changes go out one after the
 * other, each on top of the one before, so quick taps cannot overtake.
 */
export const useSaveWatchSettingsMutation = (opt?: {
  onError?: () => void;
}) => {
  const queryClient = useQueryClient();
  const queryKey = [watchKeys.getSettings];
  const mutationKey = [watchKeys.saveSettings];
  // The last one: earlier answers would undo the changes after them
  const isLast = () => queryClient.isMutating({ mutationKey }) <= 1;
  return useMutation({
    mutationKey,
    scope: { id: watchKeys.saveSettings },
    mutationFn: WatchAPI.saveSettings,
    onMutate: async ({ sport, settings }) => {
      queryClient.setQueryData<WatchSettingsResponse>(queryKey, (current) =>
        withEntry(current, {
          sport,
          settings,
          changedAt: new Date().toISOString(),
        }),
      );
      // An answer on its way holds the settings from before
      await queryClient.cancelQueries({ queryKey });
    },
    onSuccess: (entry) => {
      if (!isLast()) return;
      queryClient.setQueryData<WatchSettingsResponse>(queryKey, (current) =>
        withEntry(current, entry),
      );
    },
    onError: () => {
      if (isLast()) void queryClient.invalidateQueries({ queryKey });
      opt?.onError?.();
    },
  });
};

export const useWatchPresetsQuery = () =>
  useQuery({
    queryKey: [watchKeys.getPresets],
    queryFn: WatchAPI.getPresets,
  });

const usePresetMutation = <Input, Output>(
  mutationFn: (input: Input) => Promise<Output>,
  opt?: { onError?: () => void },
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // Awaited, so that a dialog closes on the list as it is now
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: [watchKeys.getPresets] }),
    onError: opt?.onError,
  });
};

export const useCreateWatchPresetMutation = (opt?: { onError?: () => void }) =>
  usePresetMutation(WatchAPI.createPreset, opt);

export const useRenameWatchPresetMutation = (opt?: { onError?: () => void }) =>
  usePresetMutation(WatchAPI.renamePreset, opt);

export const useDeleteWatchPresetMutation = (opt?: { onError?: () => void }) =>
  usePresetMutation(WatchAPI.deletePreset, opt);
