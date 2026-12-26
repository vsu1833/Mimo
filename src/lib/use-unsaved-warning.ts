"use client";

import { useEffect } from "react";

export const LEAVE = "You have unsaved changes. Leave without saving them?";

/** The parts of the browser's Navigation API used here; not in every TypeScript DOM library. */
type NavigateEventLike = Event & {
  navigationType: string;
  destination: { sameDocument: boolean };
};

/**
 * Warns before losing edits: on reload, on links anywhere in the app, and on
 * the browser's Back and Forward. The last needs the Navigation API; browsers
 * without it go back unasked.
 */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!link || link.getAttribute("target") === "_blank") return;
      if (!window.confirm(LEAVE)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const onNavigate = (event: Event) => {
      const { navigationType, destination, cancelable } = event as NavigateEventLike;
      // Leaving the document altogether is covered by `beforeunload`.
      if (navigationType !== "traverse" || !destination.sameDocument || !cancelable) return;
      if (!window.confirm(LEAVE)) event.preventDefault();
    };
    const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    navigation?.addEventListener("navigate", onNavigate);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
      navigation?.removeEventListener("navigate", onNavigate);
    };
  }, [dirty]);
}
