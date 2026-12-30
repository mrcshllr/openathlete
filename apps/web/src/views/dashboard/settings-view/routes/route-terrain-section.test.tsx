// @vitest-environment jsdom
import { useRouteTerrainQuery } from '@/api/route';
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  RouteTerrainSummary,
  summarizeRouteTerrain,
} from '@openathlete/shared';

import { RouteTerrainSection } from './route-terrain-section';

vi.mock('@/api/route', () => ({}));
vi.mock('@/hooks/use-units', () => ({
  useUnits: () => ({
    formatDist: (metres: number) => (metres / 1000).toFixed(2),
    distanceLabel: 'km',
  }),
}));
vi.mock('@/paraglide/messages', () => ({
  m: new Proxy(
    {},
    {
      get: (_, key) => (params?: Record<string, unknown>) =>
        [String(key), ...Object.values(params ?? {})].join(' '),
    },
  ),
}));
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Query = ReturnType<typeof useRouteTerrainQuery>;

describe('tour check', () => {
  let element: HTMLDivElement;
  let root: Root;
  const onCheck = vi.fn();
  const render = (
    summary: RouteTerrainSummary | null,
    query: Partial<Query> = {},
  ) =>
    act(async () =>
      root.render(
        <RouteTerrainSection
          summary={summary}
          query={query as Query}
          onCheck={onCheck}
        />,
      ),
    );

  beforeEach(() => {
    element = document.createElement('div');
    root = createRoot(element);
  });
  afterEach(() => act(async () => root.unmount()));

  it('is asked for, and says so when it fails', async () => {
    await render(null);
    await act(async () => element.querySelector('button')!.click());
    expect(onCheck).toHaveBeenCalledOnce();
    await render(null, { isError: true, error: new Error('503') });
    expect(element.querySelector('[role=alert]')?.textContent).toBe(
      'routes_terrain_failed',
    );
    // Another try stays possible
    expect(element.querySelector('button')?.disabled).toBe(false);
  });

  it('shows each class, what is unknown, and always the warning', async () => {
    await render(
      summarizeRouteTerrain([0, 1000, 2000, 3000], [31, 36.7, 10, null]),
    );
    const text = element.textContent;
    expect(text).toContain('routes_terrain_steepest 36');
    expect(text).toContain('routes_terrain_between 30 340.50 km');
    expect(text).toContain('routes_terrain_between 35 391.00 km');
    expect(text).toContain('routes_terrain_from 400.00 km');
    expect(text).toContain('routes_terrain_unknown 0.50 km');
    expect(text).toContain('routes_terrain_warning');
  });

  it('gives no numbers without height data', async () => {
    await render(summarizeRouteTerrain([0, 1000], [null, null]));
    expect(element.textContent).toContain('routes_terrain_no_data');
    expect(element.querySelector('dl')).toBeNull();
  });
});
