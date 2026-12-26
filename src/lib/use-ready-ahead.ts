"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** How far below what's on screen its link or button may still be. */
const NEAR = "400px";

/**
 * Gets a page ready once the element with this ref is nearly on screen: for a
 * list's next part, which whoever has scrolled to the end is likely to ask for.
 */
export function useReadyAhead<T extends Element>(href: string | null) {
  const router = useRouter();
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !href) return;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        router.prefetch(href as Route, { kind: "full" });
      },
      { rootMargin: NEAR },
    );
    near.observe(element);
    return () => near.disconnect();
  }, [href, router]);
  return ref;
}
