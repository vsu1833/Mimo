"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CardGrid } from "@/components/ui/card-grid";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import { callAction } from "@/lib/call-action";
import { cn } from "@/lib/utils";
import { loadPublicGuides } from "../actions";
import type { GuideSort, GuideSummary } from "../types";
import { GuideCard } from "./guide-card";

/** Public collections as a grid of covers, with "Load more". */
export function GuideList({
  initial,
  hasMore: initialHasMore,
  username = null,
  sortable,
}: {
  initial: GuideSummary[];
  hasMore: boolean;
  /** Only this person's, on their profile. */
  username?: string | null;
  /** Offer "Most liked" as well as newest first. */
  sortable?: boolean;
}) {
  const toast = useToast();
  const [sort, setSort] = useState<GuideSort>("recent");
  const [guides, setGuides] = useState(initial);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, startLoading] = useTransition();
  const request = useRef(0);

  // Fresh server data (after a refresh) starts over.
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setGuides(initial);
    setHasMore(initialHasMore);
    setSort("recent");
  }

  const load = (nextSort: GuideSort, offset: number) => {
    const token = ++request.current;
    startLoading(async () => {
      const result = await callAction(() => loadPublicGuides({ username, sort: nextSort, offset }));
      if (token !== request.current) return;
      if (!result.ok) {
        toast({ title: "Couldn't load collections", description: result.error, tone: "error" });
        return;
      }
      setSort(nextSort);
      setGuides((current) => {
        if (offset === 0) return result.guides;
        const seen = new Set(current.map((guide) => guide.id));
        return [...current, ...result.guides.filter((guide) => !seen.has(guide.id))];
      });
      setHasMore(result.hasMore);
    });
  };

  return (
    <div className="grid gap-6">
      {sortable ? (
        <SegmentedControl
          label="Sort collections"
          className="justify-self-start"
          options={[
            { value: "recent", label: "Newest" },
            { value: "popular", label: "Most liked picks" },
          ]}
          value={sort}
          onChange={(next) => {
            if (next !== sort) load(next, 0);
          }}
        />
      ) : null}
      <CardGrid
        layout="tiles"
        list
        className={cn("transition-opacity duration-200", loading && "opacity-60")}
        aria-label="Public collections"
        aria-busy={loading}
      >
        {guides.map((guide) => (
          <li key={guide.id} className="min-w-0">
            <GuideCard guide={guide} showAuthor={!username} />
          </li>
        ))}
      </CardGrid>
      {hasMore ? (
        <div className="flex justify-center">
          <Button variant="secondary" disabled={loading} onClick={() => load(sort, guides.length)}>
            {loading ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
