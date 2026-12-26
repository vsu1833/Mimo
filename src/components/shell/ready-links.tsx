"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { linkAt, pageBehind } from "@/lib/page-behind";

/** Long enough to tell reaching for a link from passing over it. */
const REACH_MS = 80;

/**
 * Gets a page ready as soon as someone reaches for a link to it, whichever link
 * that is: rests the pointer on it, tabs to it, or presses it. By the time
 * they've clicked it's usually there. Getting every link's page ready up front
 * would mean asking for dozens of pages nobody opens. Links that are always in
 * the same place (`data-eager` around them) don't wait to see whether the
 * pointer stays. A finger gives no warning: it's on a link once it taps it, or
 * when it scrolls the page. Rendered once, around everything.
 */
export function ReadyLinks() {
  const router = useRouter();

  useEffect(() => {
    let timer: number | undefined;
    let reached: HTMLAnchorElement | null = null;

    const prepare = (link: HTMLAnchorElement | null) => {
      const url = pageBehind(link);
      const page = url && url.pathname + url.search;
      if (!page || page === location.pathname + location.search) return;
      router.prefetch(page as Route, { kind: "full" });
    };
    const byFinger = (event: Event) =>
      event instanceof PointerEvent && event.pointerType === "touch";
    const reach = (event: Event) => {
      if (byFinger(event)) return;
      const link = linkAt(event);
      if (link === reached) return;
      reached = link;
      window.clearTimeout(timer);
      if (!link) return;
      if (link.closest("[data-eager]")) prepare(link);
      else timer = window.setTimeout(() => prepare(link), REACH_MS);
    };
    // Clicking or tapping a link focuses it too.
    const focus = (event: Event) => {
      if (linkAt(event)?.matches(":focus-visible")) reach(event);
    };
    const press = (event: Event) => {
      if (byFinger(event)) return;
      window.clearTimeout(timer);
      prepare(linkAt(event));
    };

    document.addEventListener("pointerover", reach, { passive: true });
    document.addEventListener("focusin", focus);
    document.addEventListener("pointerdown", press, { passive: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", reach);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("pointerdown", press);
    };
  }, [router]);

  return null;
}
