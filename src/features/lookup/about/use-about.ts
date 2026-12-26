"use client";

import { useEffect, useState } from "react";
import type { About } from "./types";

/** What was asked for since the page was loaded: opening it once more doesn't ask again. */
const answers = new Map<string, About>();

/**
 * What's publicly known about a film, show, book or game someone has saved.
 * Usually it's kept with it. Otherwise it's asked for while the page is already
 * there; `waiting` is for the few seconds that takes.
 */
export function useAbout(id: string, known: About | null, outdated: boolean) {
  const [answer, setAnswer] = useState<About | "none" | null>(null);

  useEffect(() => {
    if (!outdated || answers.has(id)) return;
    const left = new AbortController();
    fetch("/api/library/about", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      signal: left.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const { about } = (await response.json()) as { about: About };
        answers.set(id, about);
        setAnswer(about);
      })
      // The page is whole without it.
      .catch(() => (left.signal.aborted ? undefined : setAnswer("none")));
    return () => left.abort();
  }, [id, outdated]);

  if (!outdated) return { about: known, waiting: false };
  const about = (answer === "none" ? null : answer) ?? answers.get(id) ?? known;
  return { about, waiting: !about && answer !== "none" };
}
