"use client";

import { createContext, useContext, useState } from "react";

/**
 * What was typed but not saved yet, kept while the app is open: closing the
 * dialog by accident, or going back a step, loses nothing. It lives in the
 * signed-in part of the app only, so it's gone after signing out.
 */
export type Drafts = Map<string, Record<string, string | undefined>>;

export const DraftsContext = createContext<Drafts>(new Map());

/**
 * What a box with a suggestion in it holds: what was typed, even when that's
 * nothing, so it can be emptied to write something else. Until then, the
 * suggestion.
 */
export const typedOr = (typed: string | undefined, suggestion: string) => typed ?? suggestion;

/** Form values that survive the form. `forget` once they've been saved. */
export function useDraft<T extends Record<string, string | undefined>>(key: string, empty: T) {
  const drafts = useContext(DraftsContext);
  const [values, setValues] = useState<T>(() => ({ ...empty, ...drafts.get(key) }));
  return {
    values,
    set: (next: Partial<T>) => {
      const all = { ...values, ...next };
      setValues(all);
      if (Object.values(all).some((value) => value?.trim())) drafts.set(key, all);
      else drafts.delete(key);
    },
    forget: () => void drafts.delete(key),
  };
}
