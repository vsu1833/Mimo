"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { homeItem, mainItems } from "./navigation";
import { useAddress } from "./use-address";

/** Leaves the page that was just opened, and its pictures, the time to arrive first… */
const SETTLED_MS = 1000;
/** …and later on, someone who is only passing through the time to go on. */
const STAYING_MS = 2500;
/** One after the other: the server never has to make them all at once. */
const APART_MS = 200;

const places = [homeItem, ...mainItems].map(({ href }) => href);

/** Where nothing can be hovered, a tap comes with next to no warning. */
const byTouch = () => window.matchMedia("(hover: none)").matches;

const savesData = () =>
  Boolean((navigator as { connection?: { saveData?: boolean } }).connection?.saveData);

/**
 * Gets Home and the app's five places ready while someone reads the page they
 * opened, so going to one of them doesn't wait for anything. What's ready
 * already and still true isn't asked for again. On a touch screen it looks
 * again after each page; with a pointer, reaching for a link is enough of a
 * warning (`ReadyLinks`).
 */
export function KeepReady() {
  const router = useRouter();
  const pathname = useAddress();
  const opened = useRef(false);

  /** Gets the places ready, unless told to stop before that. */
  const prepare = useRef((after: number) => {
    const timers: number[] = [];
    const start = () => {
      if (document.visibilityState === "hidden") return;
      document.removeEventListener("visibilitychange", start);
      places.forEach((href, index) =>
        timers.push(
          window.setTimeout(
            () => {
              if (href !== location.pathname) router.prefetch(href, { kind: "full" });
            },
            after + index * APART_MS,
          ),
        ),
      );
    };
    document.addEventListener("visibilitychange", start);
    start();
    return () => {
      document.removeEventListener("visibilitychange", start);
      timers.forEach(clearTimeout);
    };
  });

  // Once, and going on to another page doesn't put it off.
  useEffect(() => (savesData() ? undefined : prepare.current(SETTLED_MS)), []);

  useEffect(() => {
    const first = !opened.current;
    opened.current = true;
    if (first || savesData() || !byTouch()) return;
    return prepare.current(STAYING_MS);
  }, [pathname]);

  return null;
}
