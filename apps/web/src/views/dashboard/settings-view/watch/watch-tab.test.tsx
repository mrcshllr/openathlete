// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  WATCH_FIELDS,
  WatchSportSettings,
  defaultWatchSportSettings,
  isGraphicWatchField,
} from '@openathlete/shared';

import { formatPace, parsePace } from './watch-limits';
import { WatchTab } from './watch-tab';

const api = vi.hoisted(() => ({ getSettings: vi.fn(), saveSettings: vi.fn() }));
vi.mock('@/api/watch/watch.api', () => ({ WatchAPI: api }));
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
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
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
  const render = async () => {
    await act(async () => {
      root.render(
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <WatchTab />
        </QueryClientProvider>,
      );
    });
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

  beforeEach(() => {
    element = document.body.appendChild(document.createElement('div'));
    root = createRoot(element);
    api.getSettings.mockResolvedValue({ sports: [entry(running)] });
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
    await render();
    await click(element.querySelector('[data-watch-slot="1"]'));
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
    await render();
    await click(element.querySelector('[data-watch-slot="0"]'));
    const pictured = [...document.querySelectorAll('[data-watch-graphic]')].map(
      (picture) => picture.getAttribute('data-watch-graphic'),
    );
    expect(new Set(pictured)).toEqual(
      new Set(Object.keys(WATCH_FIELDS).filter(isGraphicWatchField)),
    );
  });

  it('builds quick changes on one another', async () => {
    await render();
    await click(element.querySelector('#watch-map'));
    await click(element.querySelector('#watch-coloured'));
    expect(api.saveSettings.mock.lastCall![0].settings).toMatchObject({
      showMap: false,
      colouredValues: true,
    });
  });

  it('shows the settings the server kept, when the watch had newer ones', async () => {
    api.saveSettings.mockResolvedValue(
      entry({ ...running, pages: [{ fields: ['clock'] }] }),
    );
    await render();
    await click(element.querySelector('#watch-map'));
    expect(element.querySelectorAll('[data-watch-slot]')).toHaveLength(1);
  });

  it('shows the radius of a waypoint, and that of a watch app older than it', async () => {
    api.getSettings.mockResolvedValue({
      sports: [entry({ ...running, waypointRadius: 50 })],
    });
    await render();
    const radius = () =>
      element.querySelector('#watch-waypoint-radius')?.textContent;
    expect(radius()).toBe('50 m');
    await act(async () => root.unmount());

    const { waypointRadius: _, ...older } = running;
    api.getSettings.mockResolvedValue({ sports: [entry(older)] });
    root = createRoot(element);
    await render();
    expect(radius()).toBe('10 m');
  });

  it('switches the profile pages and the climb alerts of a route', async () => {
    const { routeProfile: _, climbAlerts: __, ...older } = running;
    // On for a watch app older than them, as the watch itself has it
    api.getSettings.mockResolvedValue({ sports: [entry(older)] });
    await render();
    const checked = (id: string) =>
      element.querySelector(id)?.getAttribute('aria-checked');
    expect(checked('#watch-route-profile')).toBe('true');
    expect(checked('#watch-climb-alerts')).toBe('true');
    await click(element.querySelector('#watch-route-profile'));
    await click(element.querySelector('#watch-climb-alerts'));
    expect(api.saveSettings.mock.lastCall![0].settings).toMatchObject({
      routeProfile: false,
      climbAlerts: false,
    });
  });

  it('goes back to what is saved when saving fails', async () => {
    api.saveSettings.mockRejectedValue(new Error('synthetic failure'));
    await render();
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
    await render();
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
    await render();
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
    await render();
    await click(button('watch_page_add'));
    expect(api.saveSettings.mock.lastCall![0].settings.pages).toHaveLength(5);
    expect(button('watch_page_add')).toBeUndefined();
    await click(button('watch_page_remove'));
    expect(api.saveSettings.mock.lastCall![0].settings.pages).toEqual(
      running.pages,
    );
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
