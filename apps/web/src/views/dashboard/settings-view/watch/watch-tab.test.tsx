// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MapAreaDto,
  WATCH_FIELDS,
  WatchSportSettings,
  defaultWatchSportSettings,
  isGraphicWatchField,
} from '@openathlete/shared';

import { formatPace, parsePace } from './watch-limits';
import { WatchTab } from './watch-tab';

const api = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  getPresets: vi.fn(),
  createPreset: vi.fn(),
  renamePreset: vi.fn(),
  deletePreset: vi.fn(),
}));
vi.mock('@/api/watch/watch.api', () => ({ WatchAPI: api }));
const maps = vi.hoisted(() => ({
  list: vi.fn(),
  coverage: vi.fn(),
  update: vi.fn(),
  saveKind: vi.fn(),
  create: vi.fn(),
}));
vi.mock('@/api/map-area/map-area.api', () => ({ MapAreaAPI: maps }));
vi.mock('@/api/route/route.api', () => ({
  RouteAPI: { list: () => Promise.resolve([]) },
}));
vi.mock('@/hooks/use-units', () => ({ useUnits: () => ({}) }));
vi.mock('@/paraglide/runtime', () => ({ getLocale: () => 'en' }));
// Leaflet draws nothing in jsdom
vi.mock('./maps/area-map', () => ({ default: () => null }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('@/paraglide/messages', () => ({
  m: new Proxy(
    {},
    {
      get: (_, key) => (params?: Record<string, unknown>) =>
        [String(key), ...Object.values(params ?? {})].join(' '),
    },
  ),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
// What cmdk needs that jsdom lacks
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView ??= () => {};

const entry = (settings: WatchSportSettings) => ({
  sport: 'running' as const,
  settings,
  changedAt: '2026-03-10T08:00:00.000Z',
});
// React Query tells its observers in a later task
const settled = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
const running = defaultWatchSportSettings('running');

describe('Apple Watch settings', () => {
  let element: HTMLDivElement;
  let root: Root;
  const render = async (page = '') => {
    await act(async () => {
      root.render(
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <MemoryRouter initialEntries={[`/settings?tab=watch&${page}`]}>
            <WatchTab />
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });
    await settled();
    // What the page asks for once the settings are there
    await settled();
  };
  const click = async (target: Element | null | undefined) => {
    expect(target).toBeTruthy();
    await act(async () => (target as HTMLElement).click());
    await settled();
  };
  const button = (name: string) =>
    [...document.querySelectorAll('button')].find(
      (item) => item.textContent === name,
    );

  /** An entry of a page's menu, which opens on a key as well */
  const menu = async (page: number, name: string) => {
    await act(async () => {
      element
        .querySelector(`[aria-label="watch_page_menu ${page}"]`)!
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
        );
    });
    await click(
      [...document.querySelectorAll('[role=menuitem]')].find(
        (item) => item.textContent === name,
      ),
    );
  };

  beforeEach(() => {
    element = document.body.appendChild(document.createElement('div'));
    root = createRoot(element);
    api.getSettings.mockResolvedValue({ sports: [entry(running)] });
    api.getPresets.mockResolvedValue({ presets: [] });
    maps.list.mockResolvedValue({
      areas: [],
      settings: { kind: 'VECTOR', changedAt: null },
    });
    api.saveSettings.mockImplementation(({ sport, settings }) =>
      Promise.resolve({ ...entry(settings), sport }),
    );
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    element.remove();
    vi.clearAllMocks();
  });

  it('changes one field of a page and keeps the rest', async () => {
    await render('page=pages&number=1');
    await click(element.querySelector('[data-watch-slot="1"]'));
    await click(button('watch_field_change'));
    await click(
      [...document.querySelectorAll('[cmdk-item]')].find((item) =>
        item.textContent?.includes('watch_field_altitude_profile'),
      ),
    );
    const [{ sport, settings }] = api.saveSettings.mock.calls[0];
    expect(sport).toBe('running');
    expect(settings.pages[0].fields).toEqual([
      'heartRate',
      'altitudeProfile',
      ...running.pages[0].fields.slice(2),
    ]);
    expect({ ...settings, pages: [] }).toEqual({ ...running, pages: [] });
    expect(document.querySelector('[cmdk-item]')).toBeNull();
  });

  it('shows a picture of every graphic field to choose from', async () => {
    await render('page=pages&number=1');
    await click(element.querySelector('[data-watch-slot="0"]'));
    await click(button('watch_field_change'));
    const pictured = [...document.querySelectorAll('[data-watch-graphic]')].map(
      (picture) => picture.getAttribute('data-watch-graphic'),
    );
    expect(new Set(pictured)).toEqual(
      new Set(Object.keys(WATCH_FIELDS).filter(isGraphicWatchField)),
    );
  });

  it('draws a field as it will be in the slot it is chosen for', async () => {
    api.getSettings.mockResolvedValue({
      sports: [
        entry({
          ...running,
          pages: [{ fields: ['pace', 'time', 'heartRateTrend'] }],
        }),
      ],
    });
    await render('page=pages&number=1');
    const ratio = () => {
      const [, , width, height] = document
        .querySelector('[cmdk-item] [data-watch-graphic=lapBars]')!
        .closest('svg')!
        .getAttribute('viewBox')!
        .split(' ')
        .map(Number);
      return width / height;
    };
    // The page's last field, across it; and one of the two above
    await click(element.querySelector('[data-watch-slot="2"]'));
    await click(button('watch_field_change'));
    const across = ratio();
    for (let closed = 0; closed < 2; closed++) {
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });
      await settled();
    }
    await click(element.querySelector('[data-watch-slot="0"]'));
    await click(button('watch_field_change'));
    expect(ratio()).not.toBeCloseTo(across);
  });

  describe('presets', () => {
    const preset = {
      watchPresetId: 3,
      name: 'Race',
      pages: [{ fields: ['pace', 'lapBars'] }],
    };
    beforeEach(() => api.getPresets.mockResolvedValue({ presets: [preset] }));

    it('saves the page that is edited', async () => {
      api.createPreset.mockResolvedValue(preset);
      await render('page=pages&number=2');
      await click(button('watch_preset_save_page'));
      await click(button('save'));
      expect(api.createPreset.mock.calls[0][0]).toEqual({
        name: 'sport_running watch_page_number 2',
        pages: [running.pages[1]],
      });
      expect(document.querySelector('#watch-preset-name')).toBeNull();
    });

    it('replaces the page, and takes it back', async () => {
      await render('page=pages&number=1');
      await click(element.querySelector('[data-watch-preset="3"]'));
      await click(button('watch_preset_replace_page 1'));
      expect(api.saveSettings.mock.lastCall![0].settings.pages).toEqual([
        preset.pages[0],
        ...running.pages.slice(1),
      ]);
      const undo = vi.mocked(toast.success).mock.lastCall![1]
        ?.action as unknown as { onClick: () => void };
      await act(async () => undo.onClick());
      await settled();
      expect(api.saveSettings.mock.lastCall![0].settings.pages).toEqual(
        running.pages,
      );
    });

    it('adds only the pages the watch has room for', async () => {
      api.getPresets.mockResolvedValue({
        presets: [{ ...preset, pages: running.pages.slice(0, 2) }],
      });
      await render('page=pages');
      await click(element.querySelector('[data-watch-preset="3"]'));
      // Four pages and two more are over five
      expect(button('watch_preset_add 2')?.disabled).toBe(true);
      await click(button('watch_preset_replace_all'));
      expect(api.saveSettings.mock.lastCall![0].settings.pages).toEqual(
        running.pages.slice(0, 2),
      );
    });
  });

  it('builds quick changes on one another', async () => {
    await render('page=laps');
    await click(element.querySelector('#watch-waypoint-laps'));
    await click(
      [...element.querySelectorAll('a')].find(
        (link) => link.getAttribute('aria-label') === 'ui_back',
      ),
    );
    await click(element.querySelector('a[href*="page=values"]'));
    await click(element.querySelector('#watch-coloured'));
    expect(api.saveSettings.mock.lastCall![0].settings).toMatchObject({
      waypointLaps: false,
      colouredValues: true,
    });
  });

  it('shows the settings the server kept, when the watch had newer ones', async () => {
    api.saveSettings.mockResolvedValue(
      entry({ ...running, pages: [{ fields: ['clock'] }] }),
    );
    await render('page=pages');
    await click(button('watch_page_add'));
    expect(element.querySelectorAll('[data-watch-page]')).toHaveLength(1);
  });

  it('lets the map turn with the athlete', async () => {
    api.saveSettings.mockImplementation(({ settings }) =>
      Promise.resolve(entry(settings)),
    );
    await render('page=map');
    await click(element.querySelector('#watch-map-heading'));
    expect(api.saveSettings.mock.lastCall![0].settings).toMatchObject({
      mapHeadingUp: true,
    });
    await click(element.querySelector('#watch-map'));
    expect(element.querySelector('#watch-map-heading')).toBeNull();
  });

  it('shows what lies over the map, also what only the watch knows', async () => {
    api.getSettings.mockResolvedValue({
      sports: [entry({ ...running, mapOverlay: 'slope', mapSeason: 'winter' })],
    });
    await render('page=map');
    const overlay = () =>
      element.querySelector('#watch-map-overlay')?.textContent;
    expect(overlay()).toBe('watch_map_overlay_slope');
    const season = () =>
      element.querySelector('#watch-map-season')?.textContent;
    expect(season()).toBe('watch_map_season_winter');
    await act(async () => root.unmount());

    const { mapOverlay: _, mapSeason: __, ...older } = running;
    api.getSettings.mockResolvedValue({ sports: [entry(older)] });
    root = createRoot(element);
    await render('page=map');
    expect(overlay()).toBe('watch_map_overlay_none');
    expect(season()).toBe('watch_map_season_summer');
    await act(async () => root.unmount());

    api.getSettings.mockResolvedValue({
      sports: [entry({ ...running, mapOverlay: 'runout' })],
    });
    root = createRoot(element);
    await render('page=map');
    expect(overlay()).toBe('runout');
  });

  it('shows the radius of a waypoint, and that of a watch app older than it', async () => {
    api.getSettings.mockResolvedValue({
      sports: [entry({ ...running, waypointRadius: 50 })],
    });
    await render('page=laps');
    const radius = () =>
      element.querySelector('#watch-waypoint-radius')?.textContent;
    expect(radius()).toBe('50 m');
    await act(async () => root.unmount());

    const { waypointRadius: _, ...older } = running;
    api.getSettings.mockResolvedValue({ sports: [entry(older)] });
    root = createRoot(element);
    await render('page=laps');
    expect(radius()).toBe('10 m');
  });

  it('switches the profile pages and the climb alerts of a route', async () => {
    const { routeProfile: _, climbAlerts: __, ...older } = running;
    // On for a watch app older than them, as the watch itself has it
    api.getSettings.mockResolvedValue({ sports: [entry(older)] });
    const checked = (id: string) =>
      element.querySelector(id)?.getAttribute('aria-checked');
    await render('page=pages');
    expect(checked('#watch-route-profile')).toBe('true');
    await click(element.querySelector('#watch-route-profile'));
    expect(api.saveSettings.mock.lastCall![0].settings).toMatchObject({
      routeProfile: false,
    });
    await act(async () => root.unmount());

    root = createRoot(element);
    await render('page=alerts');
    expect(checked('#watch-climb-alerts')).toBe('true');
    await click(element.querySelector('#watch-climb-alerts'));
    expect(api.saveSettings.mock.lastCall![0].settings).toMatchObject({
      climbAlerts: false,
    });
    // Off until it is asked for
    expect(checked('#watch-steep-alerts')).toBe('false');
    await click(element.querySelector('#watch-steep-alerts'));
    expect(api.saveSettings.mock.lastCall![0].settings).toMatchObject({
      steepAlerts: true,
    });
  });

  it('goes back to what is saved when saving fails', async () => {
    api.saveSettings.mockRejectedValue(new Error('synthetic failure'));
    await render('page=map');
    await click(element.querySelector('#watch-map'));
    expect(toast.error).toHaveBeenCalledWith('watch_save_failed');
    expect(
      element.querySelector('#watch-map')?.getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('sets the values under the map, without the graphic fields', async () => {
    // Saved by a watch app that had none yet
    const { mapFields: _, ...older } = running;
    api.getSettings.mockResolvedValue({ sports: [entry(older)] });
    await render('page=map');
    expect(element.querySelectorAll('[data-watch-map-slot]')).toHaveLength(2);
    await click(element.querySelector('[data-watch-map-slot="1"]'));
    expect(document.querySelector('[data-watch-graphic]')).toBeNull();
    await click(
      [...document.querySelectorAll('[cmdk-item]')].find((item) =>
        item.textContent?.includes('watch_field_calories'),
      ),
    );
    expect(api.saveSettings.mock.lastCall![0].settings).toEqual({
      ...running,
      mapFields: ['distance', 'calories'],
    });
    await click(element.querySelector('#watch-map'));
    expect(element.querySelector('[data-watch-map-slot]')).toBeNull();
  });

  it('sets the values of the interval page', async () => {
    // Saved by a watch app that had none yet
    const { intervalFields: _, ...older } = running;
    api.getSettings.mockResolvedValue({ sports: [entry(older)] });
    await render('page=intervals');
    const slots = element.querySelectorAll('[data-watch-interval-slot]');
    expect(slots).toHaveLength(4);
    await click(slots[2]);
    await click(
      [...document.querySelectorAll('[cmdk-item]')].find((item) =>
        item.textContent?.includes('watch_field_step_number'),
      ),
    );
    expect(api.saveSettings.mock.lastCall![0].settings).toEqual({
      ...running,
      intervalFields: [
        'stepRemaining',
        'stepValue',
        'stepNumber',
        'stepAverage',
      ],
    });
  });

  it('adds and removes a page', async () => {
    await render('page=pages');
    await click(button('watch_page_add'));
    expect(api.saveSettings.mock.lastCall![0].settings.pages).toHaveLength(5);
    expect(button('watch_page_add')).toBeUndefined();
    await menu(5, 'watch_page_remove');
    expect(api.saveSettings.mock.lastCall![0].settings.pages).toEqual(
      running.pages,
    );
  });

  it('duplicates a page, and copies one to another sport', async () => {
    await render('page=pages');
    await menu(2, 'watch_page_duplicate');
    const [first, second, ...rest] = running.pages;
    expect(api.saveSettings.mock.lastCall![0].settings.pages).toEqual([
      first,
      second,
      second,
      ...rest,
    ]);
    await menu(1, 'watch_page_copy');
    await click(
      [...document.querySelectorAll('[role=dialog] button')].find((item) =>
        item.textContent?.startsWith('sport_hiking'),
      ),
    );
    const hiking = defaultWatchSportSettings('hiking');
    expect(api.saveSettings.mock.lastCall![0]).toEqual({
      sport: 'hiking',
      settings: { ...hiking, pages: [...hiking.pages, first] },
    });
  });

  it('builds a page of rows', async () => {
    await render('page=pages&number=1');
    const row = (number: number, name: string) =>
      [...element.querySelectorAll(`[data-watch-row="${number}"] button`)].find(
        (item) => item.textContent === name,
      );
    const page = () => api.saveSettings.mock.lastCall![0].settings.pages[0];
    await click(row(1, 'watch_row_height_large'));
    expect(page()).toEqual({
      ...running.pages[0],
      rows: [
        { count: 2, height: 'L' },
        { count: 2, height: 'S' },
        { count: 2, height: 'S' },
      ],
    });
    await click(row(2, '1'));
    await click(button('watch_row_add'));
    // Three are as many as a row holds, eight as many as a page does
    await click(row(3, '3'));
    expect(page().rows.map((it: { count: number }) => it.count)).toEqual([
      2, 1, 3, 1,
    ]);
    expect((row(1, '3') as HTMLButtonElement).disabled).toBe(false);
    await click(row(4, '2'));
    expect((row(1, '3') as HTMLButtonElement).disabled).toBe(true);
    expect(button('watch_row_add')).toBeUndefined();
    await click(element.querySelector('[aria-label="watch_row_remove 1"]'));
    expect(page().fields.slice(0, 2)).toEqual(['distance', 'lapPace']);
  });

  it('sets up how a field is drawn', async () => {
    await render('page=pages&number=1');
    await click(element.querySelector('[data-watch-slot="0"]'));
    const page = () => api.saveSettings.mock.lastCall![0].settings.pages[0];
    await click(document.querySelector('[data-watch-display="graph"]'));
    expect(page().fields[0]).toBe('heartRateTrend');
    await click(button('15 min'));
    await click(button('watch_style_value_lap'));
    await click(button('watch_style_line_target'));
    expect(page().styles[0]).toEqual({
      display: 'graph',
      minutes: 15,
      value: 'lap',
      line: 'target',
    });
    expect(document.querySelector('#watch-hr-low')).toBeTruthy();
    // Back to a figure, which has none of it: the lap's average stays
    await click(document.querySelector('[data-watch-display="number"]'));
    expect(page()).toEqual({
      fields: ['lapHeartRate', ...running.pages[0].fields.slice(1)],
    });
    await click(button('watch_style_value_average'));
    expect(page().fields[0]).toBe('averageHeartRate');
    await click(button('watch_style_colour_zone'));
    expect(page().styles[0]).toEqual({ colour: 'zone' });
  });

  it('opens every page of the chosen sport', async () => {
    api.getSettings.mockResolvedValue({
      sports: [
        {
          ...entry({ ...defaultWatchSportSettings('hiking'), ngpWindow: 7 }),
          sport: 'hiking',
        },
      ],
    });
    await render('sport=hiking');
    expect(element.textContent).toContain('NGP Ø 7 min');
    const links = [...element.querySelectorAll('a[href*="sport=hiking"]')].map(
      (link) => new URLSearchParams(link.getAttribute('href')!).get('page'),
    );
    expect(links).toEqual([
      'pages',
      'map',
      'intervals',
      'laps',
      'alerts',
      'values',
    ]);
    await click(element.querySelector('a[href*="page=values"]'));
    expect(element.querySelector('[data-watch-sport]')?.textContent).toBe(
      'sport_hiking',
    );
    await click(element.querySelector('#watch-coloured'));
    expect(api.saveSettings.mock.lastCall![0]).toMatchObject({
      sport: 'hiking',
      settings: { ngpWindow: 7 },
    });
  });

  describe('maps', () => {
    const area: MapAreaDto = {
      mapAreaId: 7,
      name: 'Garmisch',
      pois: ['WATER', 'SUMMIT'],
      bbox: [10.95, 47.38, 11.22, 47.56],
      routeId: null,
      width: null,
      status: 'READY',
      failure: null,
      progress: 100,
      version: 'b',
      mapBytes: 4_000_000,
      heightBytes: 3_000_000,
      dataFrom: null,
      sources: [],
      watch: { version: 'b', progress: 46, at: '2026-12-30T10:00:00.000Z' },
    };
    const list = (change: Partial<MapAreaDto> = {}) =>
      maps.list.mockResolvedValue({
        areas: [{ ...area, ...change }],
        settings: { kind: 'VECTOR', changedAt: null },
      });
    beforeEach(() => {
      maps.coverage.mockResolvedValue({
        regions: [{ name: 'Alps', bbox: [9.8, 46.6, 13.2, 47.95] }],
      });
      maps.update.mockResolvedValue(area);
      maps.create.mockResolvedValue(area);
    });

    it.each([
      [{}, 'watch_map_state_loading 46'],
      [{ watch: { ...area.watch!, progress: 100 } }, 'watch_map_state_ready'],
      // The watch still holds the map from before
      [
        { watch: { ...area.watch!, version: 'a', progress: 100 } },
        'watch_map_state_waiting',
      ],
      [{ status: 'BUILDING', progress: 12 }, 'watch_map_state_building 12'],
      [{ status: 'FAILED', failure: 'OUTSIDE' }, 'watch_map_state_outside'],
    ] satisfies [Partial<MapAreaDto>, string][])(
      'says how far a map is: %j',
      async (change, text) => {
        list(change);
        await render('page=maps');
        expect(
          element.querySelector('[data-map-area="7"]')?.textContent,
        ).toContain(text);
      },
    );

    it('renames a map', async () => {
      list();
      await render('page=map-area&area=7');
      await click(
        [...element.querySelectorAll('button')].find((row) =>
          row.textContent?.startsWith('name'),
        ),
      );
      const input =
        document.querySelector<HTMLInputElement>('#watch-map-name')!;
      expect(input.value).toBe('Garmisch');
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )!.set!.call(input, ' Wetterstein ');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await click(button('save'));
      expect(maps.update).toHaveBeenCalledWith(7, { name: 'Wetterstein' });
    });

    it('chooses the places of a map, shown on the example', async () => {
      list();
      await render('page=map-area&area=7');
      await click(
        [...element.querySelectorAll('button')].find((row) =>
          row.textContent?.startsWith('watch_pois'),
        ),
      );
      const examples = (poi: string) =>
        document.querySelectorAll(`[data-poi-example="${poi}"]`).length;
      expect(examples('STOP')).toBe(0);
      await click(document.querySelector('#watch-poi-STOP'));
      expect(examples('STOP')).toBeGreaterThan(0);
      await click(document.querySelector('#watch-poi-WATER'));
      await click(button('save'));
      expect(maps.update).toHaveBeenCalledWith(7, { pois: ['SUMMIT', 'STOP'] });
    });

    it('adds a rectangle, with everything but the other places', async () => {
      list();
      await render('page=map-area-shape');
      await click(button('watch_map_download'));
      const [body] = maps.create.mock.calls[0];
      expect(body).toMatchObject({
        name: 'watch_map_default_name',
        pois: ['WATER', 'SUMMIT', 'FOOD', 'STOP'],
      });
      expect(body.shape.bbox[0]).toBeCloseTo(10.967, 2);
      // On to the map, which says how far it is
      expect(element.querySelector('[data-map-state]')).toBeTruthy();
    });
  });

  it('says so while the watch has sent nothing', async () => {
    api.getSettings.mockResolvedValue({ sports: [] });
    await render();
    expect(element.textContent).toContain('watch_not_synced');
  });

  it('reads and writes a pace', () => {
    expect(formatPace(330)).toBe('5:30');
    expect(parsePace('5:30')).toBe(330);
    expect(parsePace('5:75')).toBeNull();
    expect(parsePace('fast')).toBeNull();
  });
});
