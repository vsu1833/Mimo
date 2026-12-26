"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

const A_YEAR = 60 * 60 * 24 * 365;
const listeners = new Map<string, Set<() => void>>();

function read<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  try {
    const value = localStorage.getItem(key);
    return allowed.includes(value as T) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}

/** For the server, which can't look into localStorage. */
function writeCookie(key: string, value: string) {
  document.cookie = `${key}=${value}; path=/; max-age=${A_YEAR}; samesite=lax`;
}

/**
 * A small preference of this browser, such as a layout. It's kept in
 * localStorage, and in a cookie of the same name: a server component that
 * passes on what the cookie says (`rendered`) has the page look right from the
 * start, instead of changing once it has loaded.
 */
export function useLocalPreference<T extends string>(
  key: string,
  rendered: T,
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
    () => read(key, rendered, allowed),
    () => rendered,
  );

  // Chosen before there was a cookie, or the cookie is gone.
  useEffect(() => {
    if (value !== rendered) writeCookie(key, value);
  }, [key, value, rendered]);

  const setValue = useCallback(
    (next: T) => {
      writeCookie(key, next);
      try {
        localStorage.setItem(key, next);
      } catch {
        // Storage unavailable: it applies from the next page the server renders.
      }
      listeners.get(key)?.forEach((notify) => notify());
    },
    [key],
  );

  return [value, setValue] as const;
}
