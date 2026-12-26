"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { RecommendationGrid } from "@/features/publishing/components/recommendation-grid";
import { callAction } from "@/lib/call-action";
import { loadDiscovery } from "../actions";
import type { DiscoveryPage } from "../data";
import type { DiscoveryFilters, RecommendationSort } from "../filters";

/** A page can be mostly things already shown; look a little further then. */
const ENOUGH = 8;
const MAX_REQUESTS = 3;

/**
 * Recommendations by anyone, as the masonry wall, with "Load more". Later
 * pages keep the filters and the order as they were for the first one.
 */
export function RecommendationResults({
  initial,
  sort,
  filters,
  signedIn,
  shownElsewhere,
}: {
  initial: DiscoveryPage;
  sort: RecommendationSort;
  filters: DiscoveryFilters;
  signedIn: boolean;
  /** Ids already on the page, in other sections. */
  shownElsewhere?: string[];
}) {
  const toast = useToast();
  const [items, setItems] = useState(initial.recommendations);
  const [likedIds, setLikedIds] = useState(initial.likedIds);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [offset, setOffset] = useState(initial.nextOffset);
  const [loading, startLoading] = useTransition();
  const request = useRef(0);

  // New filters or a refresh (fresh server data) start over.
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setItems(initial.recommendations);
    setLikedIds(initial.likedIds);
    setHasMore(initial.hasMore);
    setOffset(initial.nextOffset);
  }

  const more = () => {
    const token = ++request.current;
    startLoading(async () => {
      const seen = new Set([...(shownElsewhere ?? []), ...items.map((item) => item.id)]);
      const added: DiscoveryPage["recommendations"] = [];
      const liked: string[] = [];
      let position = offset;
      let remaining = true;
      for (let tries = 0; tries < MAX_REQUESTS && remaining && added.length < ENOUGH; tries++) {
        const result = await callAction(() =>
          loadDiscovery(sort, filters, {
            offset: position,
            asOf: initial.asOf,
          }),
        );
        // The list was replaced while this was loading.
        if (token !== request.current) return;
        if (!result.ok) {
          toast({ title: "Couldn't load more", description: result.error, tone: "error" });
          break;
        }
        for (const item of result.recommendations) {
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          added.push(item);
        }
        liked.push(...result.likedIds);
        position = result.nextOffset;
        remaining = result.hasMore;
      }
      setItems((current) => [...current, ...added]);
      setLikedIds((current) => [...new Set([...current, ...liked])]);
      setOffset(position);
      setHasMore(remaining);
    });
  };

  return (
    <div className="grid gap-8">
      <RecommendationGrid recommendations={items} showAuthor engagement={{ likedIds, signedIn }} />
      {hasMore ? (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={more} disabled={loading}>
            {loading ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
