"use client";

import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { isLibraryType } from "@/features/library/item-types";
import { getJson } from "@/lib/own-api";
import type { FindType, OwnSuggestion } from "../types";
import { Thumb } from "./thumb";

/**
 * Before anything is typed: what they've been through lately and haven't said
 * a word about. If there's nothing, or it doesn't load, there's the search box.
 */
export function ToReview({
  scope,
  onOwn,
}: {
  scope: FindType | "all";
  onOwn: (href: string) => void;
}) {
  const [items, setItems] = useState<OwnSuggestion[] | null>(null);
  useEffect(() => {
    const reading = new AbortController();
    getJson<{ items: OwnSuggestion[] }>("/api/library/to-review", reading.signal).then(
      (found) => setItems(found.items),
      () => !reading.signal.aborted && setItems([]),
    );
    return () => reading.abort();
  }, []);
  const shown = (items ?? []).filter(({ type }) => scope === "all" || type === scope).slice(0, 5);

  return (
    <div>
      {shown.length ? (
        <>
          <p className="text-[0.8125rem] text-ink-muted">From your library</p>
          <ul className="-mx-2 mt-1.5">
            {shown.map(({ key, href, title, meta, image, type }) => (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => onOwn(href)}
                  className="flex min-h-14 w-full items-center gap-3 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-surface-muted"
                >
                  {type !== "collection" && isLibraryType(type) ? (
                    <Thumb url={image} type={type} className="h-12 w-9" />
                  ) : null}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{title}</span>
                    <span className="block truncate text-[0.8125rem] text-ink-muted">{meta}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {items ? (
        <p
          className={`${shown.length ? "mt-4" : ""} text-[0.8125rem] leading-relaxed text-ink-muted`}
        >
          {shown.length ? "Or search for" : "Search for"} a film, show, book, game, place or recipe.
          It&apos;s added to your library too, and you see exactly what becomes public before you
          share it.
        </p>
      ) : null}
    </div>
  );
}
