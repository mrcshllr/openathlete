// @vitest-environment jsdom
import { NAVIGATION_STYLE, clear } from '@/utils/local-storage';
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  NavigationStyle,
  setNavigationStyle,
  useNavigationStyle,
} from './use-navigation-style';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
const seen: NavigationStyle[] = [];

function Probe() {
  seen.push(useNavigationStyle());
  return null;
}

async function mount() {
  const container = document.createElement('div');
  root = createRoot(container);
  await act(async () => root!.render(<Probe />));
}

afterEach(() => {
  act(() => root?.unmount());
  seen.length = 0;
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('useNavigationStyle', () => {
  it('starts by task', async () => {
    await mount();
    expect(seen.at(-1)).toBe('tasks');
  });

  it('switches at once and keeps the choice on the device', async () => {
    await mount();
    act(() => setNavigationStyle('classic'));
    expect(seen.at(-1)).toBe('classic');
    expect(localStorage.getItem(NAVIGATION_STYLE)).toBe('classic');
  });

  it('survives signing out', () => {
    setNavigationStyle('classic');
    clear();
    expect(localStorage.getItem(NAVIGATION_STYLE)).toBe('classic');
  });

  it('ignores a value it does not know', async () => {
    localStorage.setItem(NAVIGATION_STYLE, 'sideways');
    await mount();
    expect(seen.at(-1)).toBe('tasks');
  });

  it('keeps the choice in memory where storage is refused', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    await mount();
    act(() => setNavigationStyle('classic'));
    expect(seen.at(-1)).toBe('classic');
  });
});
