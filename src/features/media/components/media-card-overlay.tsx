import { Gamepad2 } from "lucide-react";
import type { LibraryItem } from "@/features/library/types";
import { bookPercent, primaryPlatform, progressLabel } from "../progress";

/**
 * A quiet layer on a film, show, book or game's artwork: a game's platform,
 * a show's season and episode, a book's reading progress.
 */
export function MediaCardOverlay({ item }: { item: LibraryItem }) {
  if (item.deletedAt) return null;
  if (item.type === "game") {
    const platform = primaryPlatform(item);
    if (!platform) return null;
    return (
      <span className="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex h-6 max-w-[calc(100%-1.25rem)] items-center gap-1 rounded-full bg-black/55 px-2 text-[0.6875rem] font-medium text-white backdrop-blur-md">
        <Gamepad2 className="size-3 shrink-0" aria-hidden />
        <span className="truncate">{platform}</span>
      </span>
    );
  }
  if (item.type === "tv_show" && item.status === "in_progress") {
    const label = progressLabel(item);
    if (!label) return null;
    return (
      <span className="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex h-6 items-center rounded-full bg-black/55 px-2 text-[0.6875rem] font-semibold tracking-wide text-white tabular-nums backdrop-blur-md">
        {label}
      </span>
    );
  }
  if (item.type === "book" && item.status === "in_progress") {
    const percent = bookPercent(item);
    if (percent === null) return null;
    return (
      <span
        className="pointer-events-none absolute inset-x-0 bottom-0 h-1 overflow-hidden rounded-b-card bg-black/25"
        role="img"
        aria-label={`${percent}% read`}
      >
        <span className="block h-full bg-accent" style={{ width: `${Math.max(percent, 2)}%` }} />
      </span>
    );
  }
  return null;
}
