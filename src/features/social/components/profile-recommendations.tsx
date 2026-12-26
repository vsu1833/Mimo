"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Chip, ChipCount } from "@/components/ui/chip";
import { ScrollRow } from "@/components/ui/scroll-row";
import { useToast } from "@/components/ui/toast";
import { itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { RecommendationGrid } from "@/features/publishing/components/recommendation-grid";
import type { PublicRecommendation } from "@/features/publishing/types";
import { callAction } from "@/lib/call-action";
import { cn } from "@/lib/utils";
import { loadProfileRecommendations } from "../actions";

/**
 * Someone's published recommendations, newest first, with a filter by type
 * (when they've shared more than one kind) and "Load more".
 */
export function ProfileRecommendations({
  username,
  types,
  initial,
  hasMore: initialHasMore,
  likedIds: initialLikedIds,
  signedIn,
  action,
}: {
  username: string;
  types: { type: ItemType; total: number }[];
  initial: PublicRecommendation[];
  hasMore: boolean;
  /** Which of these the viewer likes. */
  likedIds: string[];
  signedIn: boolean;
  /** At the end of the row of types, e.g. where the owner manages them. */
  action?: ReactNode;
}) {
  const toast = useToast();
  const [type, setType] = useState<ItemType | null>(null);
  const [items, setItems] = useState(initial);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [likedIds, setLikedIds] = useState(initialLikedIds);
  const [loading, startLoading] = useTransition();
  const request = useRef(0);
  /** The type that's in the list now, while another may be loading. */
  const showing = useRef<ItemType | null>(null);

  // Fresh server data (after a refresh) starts over.
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setItems(initial);
    setHasMore(initialHasMore);
    setLikedIds(initialLikedIds);
    setType(null);
  }

  const total = types.reduce((sum, entry) => sum + entry.total, 0);

  const load = (nextType: ItemType | null, offset: number, shown = nextType) => {
    const token = ++request.current;
    startLoading(async () => {
      const result = await callAction(() => loadProfileRecommendations(username, nextType, offset));
      if (token !== request.current) return;
      if (!result.ok) {
        // The list still shows what it did, so the filter should say so.
        setType(shown);
        toast({ title: "Couldn't load posts", description: result.error, tone: "error" });
        return;
      }
      setItems((current) => {
        if (offset === 0) return result.recommendations;
        const seen = new Set(current.map((rec) => rec.id));
        return [...current, ...result.recommendations.filter((rec) => !seen.has(rec.id))];
      });
      showing.current = nextType;
      setHasMore(result.hasMore);
      setLikedIds((current) => [...new Set([...current, ...result.likedIds])]);
    });
  };

  const select = (next: ItemType | null) => {
    if (next === type) return;
    setType(next);
    load(next, 0, showing.current);
  };

  return (
    <div className="grid gap-5">
      <h2 className="sr-only">Posts</h2>
      {types.length > 1 || action ? (
        <div className="flex items-start justify-between gap-3">
          {types.length > 1 ? (
            <ScrollRow
              role="group"
              aria-label="Filter posts by type"
              className="-mx-4 min-w-0 gap-2 px-4 sm:mx-0 sm:flex-wrap sm:px-0"
            >
              <Chip active={type === null} onClick={() => select(null)}>
                All
                <ChipCount>{total}</ChipCount>
              </Chip>
              {types.map((entry) => (
                <Chip
                  key={entry.type}
                  active={type === entry.type}
                  onClick={() => select(entry.type)}
                >
                  {itemTypeMeta[entry.type].plural}
                  <ChipCount>{entry.total}</ChipCount>
                </Chip>
              ))}
            </ScrollRow>
          ) : (
            <span />
          )}
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}

      <div
        className={cn("transition-opacity duration-200", loading && "opacity-60")}
        aria-busy={loading}
      >
        <RecommendationGrid recommendations={items} engagement={{ likedIds, signedIn }} />
      </div>

      {hasMore ? (
        <div className="flex justify-center">
          <Button variant="secondary" disabled={loading} onClick={() => load(type, items.length)}>
            {loading ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
