// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TrainingCheckDto } from '@openathlete/shared';

import { TrainingCheckCard } from './training-check-card';

const state = vi.hoisted(() => ({
  data: undefined as unknown,
  available: true,
  asked: [] as boolean[],
}));
vi.mock('@/api/statistics', () => ({
  useTrainingCheckQuery: (_athleteId: number, enabled: boolean) => {
    state.asked.push(enabled);
    return { data: enabled ? state.data : undefined };
  },
}));
vi.mock('@/hooks/use-feature', () => ({
  useFeature: () => ({ available: state.available }),
}));
// The chart needs a laid out page: only what surrounds it is tested here
vi.mock('../ui/chart', () => ({
  ChartContainer: () => null,
  ChartTooltip: () => null,
  ChartTooltipContent: () => null,
}));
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
vi.mock('@/paraglide/runtime', () => ({ getLocale: () => 'en' }));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Fitness = TrainingCheckDto['fitness'];

const check = (fitness: Partial<Fitness>): TrainingCheckDto => ({
  from: new Date(Date.UTC(2026, 8, 28)),
  split: new Date(Date.UTC(2026, 10, 9)),
  to: new Date(Date.UTC(2026, 11, 21)),
  fitness: {
    status: 'SAME',
    needed: 6,
    counts: [8, 7],
    current: -1.2,
    previous: 0.4,
    change: -1.6,
    margin: 3.1,
    noise: 6.8,
    basis: 'SPEED',
    reference: 2.9,
    runs: [
      { eventId: 1, date: new Date(Date.UTC(2026, 9, 2)), score: 1 },
      { eventId: 2, date: new Date(Date.UTC(2026, 10, 20)), score: -2 },
    ],
    ...fitness,
  },
});

describe('TrainingCheckCard', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    state.available = true;
    state.asked = [];
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = () =>
    act(() => root.render(<TrainingCheckCard athleteId={1} />));
  const status = () => container.querySelector('[data-check-status]');

  it('says fitter with how much lower the heart rate is, never a sign', () => {
    state.data = check({
      status: 'BETTER',
      change: -6.4,
      margin: 3.9,
      basis: 'POWER',
    });
    render();
    expect(status()?.getAttribute('data-check-status')).toBe('BETTER');
    expect(status()?.textContent).toBe('training_check_better 6.4');
    expect(container.textContent).toContain('training_check_what_power');
    // The change with what it is uncertain by
    expect(container.textContent).toContain('-6.4 ± 3.9 training_check_unit');
  });

  it('says less fit with how much higher', () => {
    state.data = check({ status: 'WORSE', change: 7 });
    render();
    expect(status()?.textContent).toBe('training_check_worse 7');
  });

  it('gives a change within the noise its sign, as no verdict', () => {
    state.data = check({});
    render();
    expect(status()?.textContent).toBe('training_check_same -1.6');
    expect(container.textContent).toContain('training_check_what_speed');
    expect(container.textContent).toContain('training_check_limit_noise 6.8');
  });

  it('says why it cannot tell yet, and what counts as a run', () => {
    state.data = check({
      status: 'OPEN',
      counts: [4, 7],
      change: null,
      margin: null,
      current: 0.5,
      previous: null,
      noise: null,
    });
    render();
    expect(status()?.textContent).toBe('training_check_open 4 7 6');
    expect(container.textContent).toContain('training_check_open_hint');
    expect(container.textContent).not.toContain('training_check_limit_noise');
    expect(container.textContent).toContain('4 · 7');
  });

  it('says there is no run, rather than drawing an empty chart', () => {
    state.data = check({
      status: 'OPEN',
      counts: [0, 0],
      change: null,
      current: null,
      previous: null,
      runs: [],
    });
    render();
    expect(container.textContent).toContain('training_check_empty');
    expect(container.textContent).not.toContain('training_check_axis');
  });

  it('neither shows nor asks for the check when the feature is closed', () => {
    state.available = false;
    state.data = check({});
    render();
    expect(container.querySelector('[data-training-check]')).toBeNull();
    expect(state.asked.every((enabled) => !enabled)).toBe(true);
  });
});
