import { NAVIGATION_STYLE } from '@/utils/local-storage';
import { useSyncExternalStore } from 'react';

/**
 * How the desktop app is organised. `tasks` follows the phone (Today,
 * Calendar, Progress, Messages, Plans, Settings); `classic` is the sidebar by
 * data type it replaces, kept so a device can go back to it at any time.
 */
export type NavigationStyle = 'tasks' | 'classic';

export const DEFAULT_NAVIGATION_STYLE: NavigationStyle = 'tasks';

const listeners = new Set<() => void>();
// Where storage is refused (private mode, a sandboxed frame), the choice
// lasts until the page reloads
let unsaved: NavigationStyle | undefined;

/** The style now, outside React: for labels read while rendering */
export function getNavigationStyle(): NavigationStyle {
  return read();
}

function read(): NavigationStyle {
  try {
    const stored = localStorage.getItem(NAVIGATION_STYLE);
    return stored === 'classic' || stored === 'tasks'
      ? stored
      : DEFAULT_NAVIGATION_STYLE;
  } catch {
    return unsaved ?? DEFAULT_NAVIGATION_STYLE;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab of the same app switching applies here too
  const onStorage = (event: StorageEvent) => {
    if (event.key === NAVIGATION_STYLE) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function setNavigationStyle(style: NavigationStyle) {
  try {
    localStorage.setItem(NAVIGATION_STYLE, style);
  } catch {
    unsaved = style;
  }
  listeners.forEach((listener) => listener());
}

export function useNavigationStyle(): NavigationStyle {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_NAVIGATION_STYLE);
}

/** True when the desktop follows the phone's navigation by task. */
export function useTaskNavigation() {
  return useNavigationStyle() === 'tasks';
}
