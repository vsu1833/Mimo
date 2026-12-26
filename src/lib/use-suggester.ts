"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Suggester } from "./suggester";

/** What a suggester says, for as long as the component is there. */
export function useSuggestions<T>(suggester: Suggester<T>) {
  const state = useSyncExternalStore(suggester.subscribe, suggester.getState, suggester.getState);
  useEffect(() => {
    // Back online: what failed is asked again by itself.
    const retry = () => {
      if (suggester.getState().status === "failed") suggester.retry();
    };
    window.addEventListener("online", retry);
    return () => {
      window.removeEventListener("online", retry);
      suggester.clear();
    };
  }, [suggester]);
  return state;
}
