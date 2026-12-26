"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CardGrid } from "@/components/ui/card-grid";
import { useToast } from "@/components/ui/toast";
import { GuideCard } from "@/features/guides/components/guide-card";
import { callAction } from "@/lib/call-action";
import { loadDiscoveryCollections } from "../actions";
import type { CollectionsPage } from "../data";
import type { CollectionSort, DiscoveryFilters } from "../filters";

/** Published collections as a grid of covers, with "Load more". */
export function CollectionResults({
  initial,
  sort,
  filters,
}: {
  initial: CollectionsPage;
  sort: CollectionSort;
  filters: DiscoveryFilters;
}) {
  const toast = useToast();
  const [guides, setGuides] = useState(initial.guides);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [offset, setOffset] = useState(initial.nextOffset);
  const [loading, startLoading] = useTransition();
  const request = useRef(0);

  // New filters or a refresh (fresh server data) start over.
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setGuides(initial.guides);
    setHasMore(initial.hasMore);
    setOffset(initial.nextOffset);
  }

  const more = () => {
    const token = ++request.current;
    startLoading(async () => {
      const result = await callAction(() =>
        loadDiscoveryCollections(sort, filters, { offset, asOf: initial.asOf }),
      );
      if (token !== request.current) return;
      if (!result.ok) {
        toast({ title: "Couldn't load more", description: result.error, tone: "error" });
        return;
      }
      setGuides((current) => {
        const seen = new Set(current.map((guide) => guide.id));
        return [...current, ...result.guides.filter((guide) => !seen.has(guide.id))];
      });
      setOffset(result.nextOffset);
      setHasMore(result.hasMore);
    });
  };

  return (
    <div className="grid gap-8">
      <CardGrid layout="tiles" list aria-label="Public collections" aria-busy={loading}>
        {guides.map((guide) => (
          <li key={guide.id} className="min-w-0">
            <GuideCard guide={guide} />
          </li>
        ))}
      </CardGrid>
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
