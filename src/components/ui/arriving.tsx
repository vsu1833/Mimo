"use client";

import { startTransition, Suspense, useEffect, useReducer, type ReactNode } from "react";

/** How long React leaves a placeholder up, even when what it stands for is there. */
const HELD_BACK_MS = 300;
const LOOK_EVERY_MS = 25;

/**
 * `Suspense` for what a page is about: its placeholder at once, and what it
 * stands for as soon as that has arrived. By itself React waits until the
 * placeholder has been up for 300 ms, so that several of them don't give way
 * one after the other. That's twice as long as most pages here take. It
 * doesn't wait when something asks for the content meanwhile, so this does.
 *
 * For the one thing people opened the page for; what comes on the side is
 * better off with `Suspense`.
 */
export function Arriving({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  const [, look] = useReducer((times: number) => times + 1, 0);
  return (
    <Suspense
      fallback={
        <>
          {fallback}
          <Looking look={look} />
        </>
      }
    >
      {children}
    </Suspense>
  );
}

/** There for as long as the placeholder is. */
function Looking({ look }: { look: () => void }) {
  useEffect(() => {
    const until = performance.now() + HELD_BACK_MS;
    const timer = window.setInterval(() => {
      if (performance.now() > until) window.clearInterval(timer);
      else startTransition(look);
    }, LOOK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [look]);
  return null;
}
