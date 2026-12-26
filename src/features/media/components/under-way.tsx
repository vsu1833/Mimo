"use client";

import { SkipForward } from "lucide-react";
import Link from "next/link";
import { startTransition, useOptimistic } from "react";
import { iconButtonClasses } from "@/components/ui/button";
import { Photo } from "@/components/ui/photo";
import { useToast } from "@/components/ui/toast";
import { wholeCard } from "@/components/ui/whole-card";
import { itemHref } from "@/features/library/item-href";
import { itemTypeMeta, statusLabel } from "@/features/library/item-types";
import { setMediaProgress } from "@/features/library/tracker-actions";
import { itemImage, type LibraryItem } from "@/features/library/types";
import { callSave } from "@/lib/call-action";
import { cn } from "@/lib/utils";
import { bookPercent, itemProgress, nextEpisode, progressLabel } from "../progress";

/** The shows, books and games someone is in the middle of, last touched first. */
export function UnderWayRow({ items, className }: { items: LibraryItem[]; className?: string }) {
  return (
    <ul
      className={cn(
        "-mx-4 scrollbar-none flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 xl:grid-cols-4",
        className,
      )}
    >
      {items.map((item) => (
        <li key={item.id} className="w-64 shrink-0 sm:w-auto">
          <UnderWay item={item} />
        </li>
      ))}
    </ul>
  );
}

type Place = { season: number | null; episode: number | null };

/** How far they are, and for a show the way to say they've seen another episode. */
function UnderWay({ item: saved }: { item: LibraryItem }) {
  const toast = useToast();
  const [item, move] = useOptimistic(saved, (current, progress: Place) => ({
    ...current,
    metadata: { ...current.metadata, progress: { ...progress } },
  }));
  const Icon = itemTypeMeta[item.type].icon;
  const percent = item.type === "book" ? bookPercent(item) : null;

  const goTo = (place: Place, undo?: Place) =>
    startTransition(async () => {
      move(place);
      const result = await callSave(() => setMediaProgress(item.id, place));
      if (!result.ok) {
        toast({ title: "Couldn't save progress", description: result.error, tone: "error" });
      } else if (undo) {
        toast({
          title: `${item.title}: season ${place.season}, episode ${place.episode}`,
          action: { label: "Undo", onClick: () => goTo(undo) },
        });
      }
    });
  const watchNext = () => {
    const { season, episode } = itemProgress(item);
    goTo(nextEpisode(item), { season, episode });
  };

  return (
    <div className="relative flex h-full items-center gap-3 rounded-card border border-line bg-surface p-2.5 pr-3 transition-colors hover:border-line-strong">
      <span className="relative flex h-16 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[0.375rem] bg-surface-muted text-ink-subtle">
        <Photo
          src={itemImage(item)}
          fill
          sizes="44px"
          className="object-cover"
          instead={<Icon className="size-4" aria-hidden />}
        />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 text-sm leading-snug font-medium text-ink">
          <Link href={itemHref(item.type, item.id)} className={wholeCard}>
            {item.title}
          </Link>
        </h3>
        <p className="mt-0.5 truncate text-[0.8125rem] text-ink-muted tabular-nums">
          {progressLabel(item) ?? statusLabel(item.type, item.status)}
        </p>
        {percent ? (
          <div aria-hidden className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-muted">
            <div className="h-full rounded-full bg-sage" style={{ width: `${percent}%` }} />
          </div>
        ) : null}
      </div>
      {item.type === "tv_show" ? (
        <button
          type="button"
          title="Next episode"
          aria-label={`Next episode of ${item.title}`}
          onClick={watchNext}
          className={cn(iconButtonClasses({ size: "sm" }), "relative z-10 shrink-0")}
        >
          <SkipForward aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
