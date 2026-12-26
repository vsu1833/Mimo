"use client";

import { useEffect } from "react";

/**
 * Goes to the section in the address once it has loaded: it streams in after
 * the page, so the browser may have looked for it too early.
 */
export function ScrollToHash() {
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);
  return null;
}
