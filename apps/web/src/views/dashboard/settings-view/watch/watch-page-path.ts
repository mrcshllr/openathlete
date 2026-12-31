import { m } from '@/paraglide/messages';

/**
 * The pages below "Apple Watch". Each has its own address, so the back
 * gesture of a phone leads to the menu again.
 */
export const WATCH_PAGES = [
  'maps',
  'map-area',
  'map-area-shape',
  'pages',
  'map',
  'intervals',
  'laps',
  'alerts',
  'values',
] as const;
export type WatchPage = (typeof WATCH_PAGES)[number];

const TITLES: Record<WatchPage, () => string> = {
  maps: () => m.watch_maps(),
  'map-area': () => m.watch_map(),
  'map-area-shape': () => m.watch_maps_section(),
  pages: () => m.watch_pages(),
  map: () => m.watch_map_page(),
  intervals: () => m.watch_interval_page(),
  laps: () => m.watch_laps(),
  alerts: () => m.watch_alerts(),
  values: () => m.watch_values(),
};

export const watchPage = (search: URLSearchParams): WatchPage | null =>
  WATCH_PAGES.find((page) => page === search.get('page')) ?? null;

/** Which of the data pages is opened, from 1; none is their list */
export const watchDataPage = (search: URLSearchParams): number | null =>
  Number(search.get('number')) || null;

export const watchPageTitle = (search: URLSearchParams): string | null => {
  const page = watchPage(search);
  if (page === 'map-area-shape' && !search.has('area'))
    return m.watch_maps_add();
  const number = watchDataPage(search);
  if (page === 'pages' && number) return m.watch_page_number({ number });
  return page && TITLES[page]();
};

/** Relative to the settings, where all these pages are */
export const watchPagePath = (
  page: WatchPage | null,
  params: Record<string, string | number> = {},
): string => {
  const search = new URLSearchParams({
    tab: 'watch',
    ...(page && { page }),
    ...Object.fromEntries(
      Object.entries(params).map(([key, value]) => [key, String(value)]),
    ),
  });
  return `?${search}`;
};
