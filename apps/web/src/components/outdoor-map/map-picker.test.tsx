// @vitest-environment jsdom
import { userKeys } from '@/api/user/user.keys';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { MapPicker } from './map-picker';
import { switchMap, useMapChoice } from './use-map-choice';

const updateAccount = vi.hoisted(() => vi.fn(() => Promise.resolve({})));
vi.mock('@/api/user/user.api', () => ({
  UserAPI: { getMe: vi.fn(), updateAccount },
}));
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
window.matchMedia ??= () =>
  ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList;

let shown: unknown;
function Shown() {
  shown = useMapChoice('hiking').choice;
  return null;
}

let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData([userKeys.getMe], {
    mapSettings: { running: { map: 'topo', overlays: [] } },
  });
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Shown />
        <MapPicker sport="hiking" without={['gradient']} />
      </QueryClientProvider>,
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  switchMap('hiking', null);
  document.body.innerHTML = '';
});

const button = (text: string) =>
  [...document.querySelectorAll('button')].find(
    (element) =>
      element.textContent === text ||
      element.getAttribute('aria-label') === text,
  );
const press = (text: string) =>
  act(async () => {
    const found = button(text);
    if (!found) throw new Error(`No button ${text}`);
    found.click();
  });

it('switches the map at once, and saves it only when asked to', async () => {
  expect(shown).toMatchObject({ map: 'summer' });
  await press('Map and layers');
  expect(button('Gradient of the track')).toBeUndefined();

  await press('Mountains, winter');
  expect(shown).toMatchObject({ map: 'winter' });
  await press('Slope steepness');
  expect(shown).toEqual({
    map: 'winter',
    overlays: ['skiTours', 'contours', 'huts'],
  });
  expect(updateAccount).not.toHaveBeenCalled();

  await press('Save as default for Hiking');
  expect(shown).toMatchObject({ map: 'winter' });
  // With the choices of the other sports
  expect(updateAccount).toHaveBeenCalledExactlyOnceWith(
    {
      mapSettings: {
        running: { map: 'topo', overlays: [] },
        hiking: { map: 'winter', overlays: ['skiTours', 'contours', 'huts'] },
      },
    },
    expect.anything(),
  );
  expect(button('Back to the default')).toBeUndefined();
});
