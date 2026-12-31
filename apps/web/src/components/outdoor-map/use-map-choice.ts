import { useGetMeQuery, useUpdateAccountMutation } from '@/api/user';
import { userKeys } from '@/api/user/user.keys';
import { m } from '@/paraglide/messages';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { toast } from 'sonner';

import {
  type MapChoice,
  type MapSettings,
  type MapSport,
  User,
  mapChoiceFor,
  readMapSettings,
} from '@openathlete/shared';

/** The athlete's standard map of each sport, saved with their account */
export function useMapSettings() {
  const queryClient = useQueryClient();
  const { data: me } = useGetMeQuery();
  const settings = useMemo(
    () => readMapSettings(me?.mapSettings),
    [me?.mapSettings],
  );
  const { mutate } = useUpdateAccountMutation({
    // One after the other: each holds the choices of all sports
    scope: { id: 'map-settings' },
    onError: () => {
      toast.error(m.map_choice_save_failed());
      void queryClient.invalidateQueries({ queryKey: [userKeys.getMe] });
    },
  });
  /** Null: back to the suggestion */
  const save = useCallback(
    (sport: MapSport, choice: MapChoice | null) => {
      const { [sport]: _, ...others } = readMapSettings(
        queryClient.getQueryData<User>([userKeys.getMe])?.mapSettings,
      );
      const next: MapSettings = choice
        ? { ...others, [sport]: choice }
        : others;
      queryClient.setQueryData<User>([userKeys.getMe], (old) =>
        old ? { ...old, mapSettings: next } : old,
      );
      // What was switched on a map gives way to the new standard
      switchMap(sport, null);
      mutate({ mapSettings: next });
    },
    [queryClient, mutate],
  );
  return { settings, save };
}

// What is switched on a map holds for its sport until the app is reloaded:
// the next activity opens as this one was left
let switched: MapSettings = {};
const listeners = new Set<() => void>();

export function switchMap(sport: MapSport, choice: MapChoice | null) {
  const { [sport]: _, ...others } = switched;
  switched = choice ? { ...others, [sport]: choice } : others;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The map a sport shows now */
export function useMapChoice(sport: MapSport) {
  const { settings, save } = useMapSettings();
  const current = useSyncExternalStore(subscribe, () => switched)[sport];
  return {
    choice: current ?? mapChoiceFor(settings, sport),
    /** It differs from the standard */
    isSwitched: current !== undefined,
    save,
  };
}
