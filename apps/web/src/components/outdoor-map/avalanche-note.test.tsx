// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

import type {
  AvalancheBulletinDto,
  AvalancheBulletinListDto,
} from '@openathlete/shared';

import { AvalancheNote } from './avalanche-note';
import { regionReports } from './avalanche-report';
import type { Avalanche } from './use-avalanche';

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
window.matchMedia ??= () =>
  ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList;

const bulletin = (day: number): AvalancheBulletinDto => ({
  id: `${day}`,
  regionIds: ['AT-07-04'],
  publishedAt: new Date(2026, 11, day - 1, 17).toISOString(),
  validFrom: new Date(2026, 11, day - 1, 17).toISOString(),
  validTo: new Date(2026, 11, day, 17).toISOString(),
  source: { name: 'Tirol', website: 'https://lawinen.report', license: null },
  dangerRatings: [{ level: 3, lower: null, upper: null, period: 'all_day' }],
  problems: [],
  highlights: `Words of ${day}`,
  activity: '',
  snowpack: '',
  tendency: '',
});
const list: AvalancheBulletinListDto = {
  regions: [{ id: 'AT-07-04', name: 'Karwendel', rings: [[[11, 47]]] }],
  bulletins: [28, 29, 30].map(bulletin),
  incomplete: false,
};

let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = '';
});

async function show(now: Date, change: Partial<Avalanche> = {}) {
  const reports = regionReports(list, now);
  const avalanche: Avalanche = {
    now,
    slopes: { parts: [], signature: '' },
    reports,
    bulletins: list.bulletins,
    isNear: true,
    here: reports[0],
    inSight: reports,
    isLoading: false,
    isUnreachable: false,
    isIncomplete: false,
    ...change,
  };
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root!.render(<AvalancheNote avalanche={avalanche} isDrawn />),
  );
}
const text = () => document.body.textContent ?? '';
const at = (day: number) => new Date(2026, 11, day, 12);

it('names the level and how long it holds', async () => {
  await show(at(30));
  expect(text()).toContain('Karwendel');
  expect(text()).toContain('3 considerable');
  expect(text()).toContain('Valid until');
  expect(text()).not.toContain('expired');
});

it('says that a bulletin is over, and which day it was for', async () => {
  await show(new Date(2027, 0, 1, 12));
  expect(text()).toContain('Bulletin from two days ago, expired');
});

it('says so when there is none that counts', async () => {
  await show(new Date(2027, 0, 3, 12));
  expect(text()).toContain('No current avalanche bulletin');
  expect(text()).not.toContain('considerable');
});

it('tells what is not known apart', async () => {
  const nothing = { here: undefined, inSight: [], reports: [] };
  await show(at(30), { ...nothing, isUnreachable: true, isIncomplete: true });
  expect(text()).toBe('The avalanche bulletin cannot be loaded');
  await act(async () => root!.unmount());
  await show(at(30), nothing);
  expect(text()).toBe('No avalanche bulletin for this area');
});

it('opens the bulletins, the valid one first and the old ones marked', async () => {
  await show(at(30));
  await act(async () => document.querySelector('button')!.click());
  expect(text()).toContain('Words of 30');
  const days = document.querySelectorAll(
    '[aria-label="Last bulletins"] button',
  );
  expect(days).toHaveLength(3);
  await act(async () => (days[2] as HTMLButtonElement).click());
  expect(text()).toContain('Words of 28');
  expect(text()).toContain('Only to read up on');
});
