// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SPORT_TYPE } from '@openathlete/shared';

import { EfficiencyCard } from './efficiency-card';

const response = vi.hoisted(() => ({
  data: undefined as unknown,
  // The same period a year before
  before: undefined as unknown,
}));
vi.mock('@/api/statistics', () => ({
  useStatisticsEfficiencyQuery: ({ from }: { from: Date }) => ({
    data: from.getFullYear() < 2026 ? response.before : response.data,
  }),
}));
// The chart needs a laid out page: only what surrounds it is tested here
vi.mock('../ui/chart', () => ({
  ChartContainer: () => null,
  ChartTooltip: () => null,
  ChartTooltipContent: () => null,
}));
vi.mock('./metric-info', () => ({ MetricInfo: () => null }));
// The export button reads Garmin data through React Query
vi.mock('./export-button', () => ({ ExportButton: () => null }));
// Every message renders as its key, followed by its parameters
vi.mock('@/paraglide/messages', () => ({
  m: new Proxy(
    {},
    {
      get: (_target, key) => (params?: Record<string, unknown>) =>
        [String(key), ...Object.values(params ?? {})].join(' '),
    },
  ),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const run = (
  day: number,
  factor: number,
  decoupling: number | null = null,
) => ({
  eventId: day,
  name: `Run ${day}`,
  date: new Date(Date.UTC(2026, 9, day)),
  steady: true,
  factor,
  powerFactor: null,
  effectiveness: null,
  decoupling,
});

describe('EfficiencyCard', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = () =>
    act(() =>
      root.render(
        <EfficiencyCard
          athleteId={1}
          period={
            {
              start: new Date(Date.UTC(2026, 8, 1)),
              end: new Date(Date.UTC(2026, 11, 1)),
            } as never
          }
          sport={SPORT_TYPE.RUNNING}
          visible
        />,
      ),
    );

  it('offers the figures the runs have, and says what the chosen one is', () => {
    response.data = { runs: [run(1, 1.6, 3), run(21, 1.68)], hasWeight: true };
    response.before = { runs: [], hasWeight: true };
    render();
    const tabs = [...container.querySelectorAll('[role="tab"]')].map(
      (tab) => tab.textContent,
    );
    // No power meter: no power per beat, no running effectiveness
    expect(tabs).toEqual([
      'statistics_efficiency_factor_pace',
      'statistics_decoupling',
    ]);
    expect(container.querySelector('[data-efficiency-what]')?.textContent).toBe(
      'statistics_efficiency_what_factor',
    );
    // Two runs: no range to stand in, and none to compare with last year
    expect(container.textContent).not.toContain('statistics_efficiency_status');
    expect(container.textContent).toContain(
      'statistics_efficiency_year_open 2 0 8',
    );
    expect(container.textContent).toContain(
      'statistics_efficiency_read_limit 28',
    );
  });

  /** Steady runs every other day, their factors around a middle */
  const runs = (middle: number, count: number, spread = 0.02) => ({
    runs: Array.from({ length: count }, (_, index) =>
      run(1 + index * 2, middle + spread * ((index % 5) - 2), 4),
    ),
    hasWeight: true,
  });

  it('says where the latest runs stand, and reads the year as progress', () => {
    response.data = runs(1.6, 30);
    response.before = runs(1.5, 12);
    render();
    expect(container.textContent).toMatch(
      /statistics_efficiency_status_within 8 1\.6\d 1\.5\d 1\.6\d/,
    );
    expect(container.textContent).toMatch(
      /statistics_efficiency_year_better 1\.60 1\.50 \S+ [67]([.,]\d)?\s?%/,
    );
  });

  it('reads a difference within the spread of the runs as no clear change', () => {
    response.data = runs(1.52, 12, 0.2);
    response.before = runs(1.5, 12, 0.2);
    render();
    expect(container.textContent).toContain('statistics_efficiency_year_same');
    expect(container.textContent).not.toContain('_year_better');
  });

  it('shows decoupling run by run, without a reading over the runs', () => {
    response.data = runs(1.6, 30);
    response.before = runs(1.5, 12);
    render();
    const tab = [...container.querySelectorAll('[role="tab"]')].find(
      (item) => item.textContent === 'statistics_decoupling',
    ) as HTMLElement;
    act(() => tab.click());
    expect(container.textContent).toContain(
      'statistics_efficiency_decoupling_limit',
    );
    expect(container.textContent).not.toContain('statistics_efficiency_status');
    expect(container.textContent).not.toContain('statistics_efficiency_year');
    expect(container.textContent).not.toContain(
      'statistics_efficiency_read_limit',
    );
  });

  it('asks for a weight where power could give running effectiveness', () => {
    response.data = {
      runs: [{ ...run(1, 1.6), powerFactor: 2.1 }],
      hasWeight: false,
    };
    render();
    expect(container.textContent).toContain('statistics_efficiency_no_weight');
  });

  it('says so when no run has a figure', () => {
    response.data = { runs: [], hasWeight: false };
    render();
    expect(container.textContent).toContain('statistics_efficiency_empty');
  });
});
