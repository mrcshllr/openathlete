// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SPORT_TYPE } from '@openathlete/shared';

import { EfficiencyCard } from './efficiency-card';

const response = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock('@/api/statistics', () => ({
  useStatisticsEfficiencyQuery: () => ({ data: response.data }),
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
          period={{ start: new Date(), end: new Date() } as never}
          sport={SPORT_TYPE.RUNNING}
          visible
        />,
      ),
    );

  it('offers the figures the runs have, and says what the chosen one is', () => {
    response.data = { runs: [run(1, 1.6, 3), run(21, 1.68)], hasWeight: true };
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
    // Two runs: too few to read a trend, and the card says so
    expect(container.textContent).toContain(
      'statistics_efficiency_trend_open 2 8',
    );
    expect(container.textContent).toContain(
      'statistics_efficiency_read_limit 28',
    );
  });

  it('reads a rise that stands out as a positive development', () => {
    response.data = {
      runs: Array.from({ length: 10 }, (_, index) =>
        run(1 + index * 4, 1.5 + 0.02 * index + (index % 2 ? 0.01 : -0.01)),
      ),
      hasWeight: true,
    };
    render();
    expect(container.textContent).toMatch(
      /statistics_efficiency_trend_factor_up 1[0-3](\.\d)?% 1\.5\d 1\.6\d/,
    );
  });

  it('reads a move within the spread of the runs as no clear change', () => {
    response.data = {
      runs: Array.from({ length: 10 }, (_, index) =>
        run(1 + index * 4, 1.5 + 0.005 * index + (index % 2 ? 0.2 : -0.2)),
      ),
      hasWeight: true,
    };
    render();
    expect(container.textContent).toContain('statistics_efficiency_trend_same');
    expect(container.textContent).not.toContain('_trend_factor_');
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
