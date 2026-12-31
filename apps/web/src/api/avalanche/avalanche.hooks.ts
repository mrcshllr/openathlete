import { getLocale } from '@/paraglide/runtime';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { AvalancheAPI } from './avalanche.api';

const MINUTE_MS = 60_000;

/**
 * The bulletins of the regions in a rectangle: `west,south,east,north`, null
 * while none is needed. Whether one is still valid is up to the caller.
 */
export const useAvalancheBulletinsQuery = (bbox: string | null) => {
  // The services write in both; the other languages of the app read English
  const lang = getLocale() === 'de' ? 'de' : 'en';
  return useQuery({
    queryKey: ['AvalancheAPI.list', lang, bbox],
    queryFn: () => AvalancheAPI.list({ lang, bbox: bbox!, areas: 'false' }),
    enabled: bbox !== null,
    staleTime: 5 * MINUTE_MS,
    refetchInterval: 15 * MINUTE_MS,
    // The regions already known stay while the map is moved on
    placeholderData: keepPreviousData,
  });
};
