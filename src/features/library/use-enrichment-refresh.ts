"use client";

import { useEffect } from "react";
import { showProcessed } from "@/features/enrichment/actions";
import { postJson } from "@/lib/own-api";
import { readingOf } from "./details";
import type { LibraryItem } from "./types";

/** When to look first; after that, less and less often. Most pages take 2 to 5 seconds. */
const FIRST_LOOK_MS = 2000;
const SLOWER = 1.25;
const SLOWEST_MS = 30_000;
const GIVE_UP_MS = 15 * 60_000;
/** Most saves asked about at once. */
const MOST = 100;
/** Marks one whose page is shown already, and only the notes are missing. */
const READ = "+";

/**
 * Shows what's found in a link or file as soon as it has been read, and its
 * notes once they're made, which takes longer. While anything shown is waiting
 * for either, this asks in the background how it's going, and only fetches the
 * page again when there's something new.
 */
export function useEnrichmentRefresh(items: LibraryItem[]) {
  const waiting = items
    .filter(
      (item) =>
        !item.pending &&
        !item.deletedAt &&
        (item.enrichment.status === "pending" || item.enrichment.status === "processing"),
    )
    .slice(0, MOST)
    .map((item) => (readingOf(item).ai === "making" ? `${item.id}${READ}` : item.id))
    .join();

  useEffect(() => {
    if (!waiting) return;
    const marked = waiting.split(",");
    const ids = marked.map((id) => id.replace(READ, ""));
    const left = new AbortController();
    const until = Date.now() + GIVE_UP_MS;
    let pause = FIRST_LOOK_MS;
    let timer = window.setTimeout(look, pause);

    async function look() {
      if (document.visibilityState === "visible") {
        try {
          const now = await postJson<{ waiting: string[]; read: string[] }>(
            "/api/library/waiting",
            { ids },
            left.signal,
          );
          const news = now.read.some((id) => !marked.includes(`${id}${READ}`));
          if (news || now.waiting.length < ids.length) await showProcessed();
        } catch {
          // Offline, or the page was left. The next look may get through.
        }
      }
      if (left.signal.aborted || Date.now() > until) return;
      pause = Math.min(pause * SLOWER, SLOWEST_MS);
      timer = window.setTimeout(look, pause);
    }

    return () => {
      left.abort();
      window.clearTimeout(timer);
    };
  }, [waiting]);
}
