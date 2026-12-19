"use client";

import { useCallback, useSyncExternalStore } from "react";

const listeners = new Map<string, Set<() => void>>();

function read<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  try {
    const value = localStorage.getItem(key);
    return allowed.includes(value as T) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * A small string preference persisted in localStorage (e.g. a layout toggle).
 * Server render uses the fallback; the stored value applies after hydration.
 */
export function useLocalPreference<T extends string>(
  key: string,
  fallback: T,
  allowed: readonly T[],
) {
  const subscribe = useCallback(
    (notify: () => void) => {
      const set = listeners.get(key) ?? new Set();
      set.add(notify);
      listeners.set(key, set);
      return () => set.delete(notify);
    },
    [key],
  );

  const value = useSyncExternalStore(
    subscribe,
    () => read(key, fallback, allowed),
    () => fallback,
  );

  const setValue = useCallback(
    (next: T) => {
      try {
        localStorage.setItem(key, next);
      } catch {
        // Storage unavailable; the preference won't persist.
      }
      listeners.get(key)?.forEach((notify) => notify());
    },
    [key],
  );

  return [value, setValue] as const;
}
