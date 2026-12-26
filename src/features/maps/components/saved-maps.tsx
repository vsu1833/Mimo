"use client";

import { Bookmark, MapPinOff } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button, buttonClasses, textLinkClasses } from "@/components/ui/button";
import { CardGrid } from "@/components/ui/card-grid";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { callAction } from "@/lib/call-action";
import { pagesOutdated } from "@/lib/kept-pages";
import { cn } from "@/lib/utils";
import { loadSavedMaps, setMapSaved } from "../actions";
import { mapSavedChanged } from "../saved-store";
import type { SavedMap } from "../types";
import { MapCard } from "./map-card";

interface Page {
  saved: SavedMap[];
  hasMore: boolean;
  nextOffset: number;
}

/**
 * Maps the person saved, as they are publicly right now. One that's no longer
 * published says only that; it comes back if its author publishes it again.
 */
export function SavedMaps({ initial }: { initial: Page }) {
  const toast = useToast();
  const [page, setPage] = useState(initial);
  const [pending, startAction] = useTransition();

  // The page was read again (a map was just saved, say): start over.
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    setPage(initial);
  }

  const more = () =>
    startAction(async () => {
      const result = await callAction(() => loadSavedMaps(page.nextOffset));
      if (!result.ok) {
        toast({ title: "Couldn't load more maps", description: result.error, tone: "error" });
        return;
      }
      setPage((current) => {
        const seen = new Set(current.saved.map((entry) => entry.id));
        return {
          saved: [...current.saved, ...result.saved.filter((entry) => !seen.has(entry.id))],
          hasMore: result.hasMore,
          nextOffset: result.nextOffset,
        };
      });
    });

  const remove = (entry: SavedMap) =>
    startAction(async () => {
      const result = await callAction(() => setMapSaved(entry.id, false));
      if (!result.ok) {
        toast({ title: "That didn't work", description: result.error, tone: "error" });
        return;
      }
      mapSavedChanged(entry.id, false, result.at);
      pagesOutdated();
      setPage((current) => ({
        ...current,
        saved: current.saved.filter(({ id }) => id !== entry.id),
        nextOffset: Math.max(0, current.nextOffset - 1),
      }));
      toast({ title: "Removed from your saved maps" });
    });

  if (!page.saved.length && !page.hasMore) {
    return (
      <EmptyState
        icon={Bookmark}
        title="No saved maps yet"
        description="Save a map someone published and it's kept here, always up to date with their version."
        action={
          <Link href="/maps" className={buttonClasses()}>
            Browse Community Maps
          </Link>
        }
      />
    );
  }

  return (
    <div className="grid gap-8">
      <CardGrid layout="tiles" list heading="Saved maps" aria-busy={pending}>
        {page.saved.map((entry) => (
          <li key={entry.id} className="min-w-0">
            {entry.map ? (
              <MapCard map={entry.map} />
            ) : (
              <>
                <div className="flex aspect-[4/3] items-center justify-center rounded-card border border-dashed border-line-strong">
                  <MapPinOff className="size-5 text-ink-subtle" aria-hidden />
                </div>
                <p className="mt-2.5 text-sm font-medium text-ink">This map isn&apos;t available</p>
                <p className="mt-0.5 text-[0.8125rem] text-ink-muted">
                  Its author isn&apos;t sharing it right now.
                </p>
              </>
            )}
            <button
              type="button"
              className={cn(textLinkClasses, "mt-1.5 text-[0.8125rem]")}
              disabled={pending}
              aria-label={`Remove ${entry.map?.title ?? "the unavailable map"} from your saved maps`}
              onClick={() => remove(entry)}
            >
              Remove
            </button>
          </li>
        ))}
      </CardGrid>
      {page.hasMore ? (
        <div className="flex justify-center">
          <Button variant="secondary" disabled={pending} onClick={more}>
            {pending ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
