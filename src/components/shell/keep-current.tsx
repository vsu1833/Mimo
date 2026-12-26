"use client";

import { useRouter } from "next/navigation";
import { startTransition, useCallback, useEffect, useRef } from "react";
import { FOLLOWING_PATH } from "@/features/community/paths";
import { fetchCurrent } from "@/features/notifications/fetch";
import { resetNotifications, setUnread } from "@/features/notifications/store";
import type { Current } from "@/features/notifications/types";
import { pagesOutdated, takeOutdated } from "@/lib/kept-pages";
import { showsOwnThings } from "./navigation";
import { useAddress } from "./use-address";

/** How often moving around may ask the server again… */
const MOVING_MS = 30_000;
/** …and coming back to this tab, which is when something was done elsewhere. */
const COMING_BACK_MS = 3_000;

/**
 * Keeps what the browser shows true. The bell's count, and the pages it keeps:
 * when something was saved or changed elsewhere (by the browser extension, in
 * another tab, on another device), they're read again. Straight away if one of
 * them is open, or else when the person gets to one.
 *
 * Rendered once, in the app's layout. `current` is new each time the server
 * renders the page again, so what someone changes here never looks like
 * something that happened elsewhere.
 */
export function KeepCurrent({ current }: { current: Current | null }) {
  const router = useRouter();
  const pathname = useAddress();
  const library = useRef<string | null>(null);
  const askedAt = useRef(0);
  const wentBackTo = useRef<string | null>(null);

  const readAgain = useCallback(() => startTransition(() => router.refresh()), [router]);

  useEffect(() => {
    if (!current) return;
    library.current = current.library;
    askedAt.current = Date.now();
    setUnread(current.unread);
  }, [current]);

  useEffect(() => {
    const ask = async (every: number) => {
      if (document.visibilityState === "hidden" || Date.now() - askedAt.current < every) return;
      askedAt.current = Date.now();
      const before = library.current;
      // Only a convenience: keeps what's there, and asks again later.
      const now = await fetchCurrent().catch(() => null);
      if (!now) return;
      setUnread(now.unread);
      // The page was read again in the meantime, which is newer than this.
      if (library.current !== before) return;
      library.current = now.library;
      if (before === null || before === now.library) return;
      if (showsOwnThings(location.pathname)) readAgain();
      else pagesOutdated();
    };
    void ask(MOVING_MS);
    const comingBack = () => void ask(COMING_BACK_MS);
    document.addEventListener("visibilitychange", comingBack);
    window.addEventListener("focus", comingBack);
    return () => {
      document.removeEventListener("visibilitychange", comingBack);
      window.removeEventListener("focus", comingBack);
    };
  }, [pathname, readAgain]);

  useEffect(() => {
    const wentBack = () => {
      wentBackTo.current = location.pathname;
    };
    window.addEventListener("popstate", wentBack);
    return () => window.removeEventListener("popstate", wentBack);
  }, []);

  useEffect(() => {
    const back = wentBackTo.current === pathname;
    wentBackTo.current = null;
    // Going back to a list of posts returns to the same place in it.
    if (!showsOwnThings(pathname) && (back || pathname !== FOLLOWING_PATH)) return;
    if (takeOutdated()) readAgain();
  }, [pathname, readAgain]);

  useEffect(() => resetNotifications, []);

  return null;
}
