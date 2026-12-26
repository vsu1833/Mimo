import { itemDetails } from "@/features/library/details";
import type { LibraryItem } from "@/features/library/types";

/**
 * Lightweight progress for TV shows and books, kept in `metadata.progress`
 * and written only by the owner (automatic processing never touches it).
 */
export interface MediaProgress {
  season: number | null;
  episode: number | null;
  page: number | null;
  percent: number | null;
}

function count(value: unknown, min: number, max: number) {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;
}

export function itemProgress(item: Pick<LibraryItem, "metadata">): MediaProgress {
  const raw = item.metadata.progress;
  const progress =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    season: count(progress.season, 1, 200),
    episode: count(progress.episode, 1, 2000),
    page: count(progress.page, 0, 100000),
    percent: count(progress.percent, 0, 100),
  };
}

/** Changes only when the saved progress does, and not with a new status or rating. */
export function progressKey(item: Pick<LibraryItem, "metadata">): string {
  return Object.values(itemProgress(item)).join("|");
}

/** A whole-number detail such as a book's page count or a show's seasons. */
export function detailNumber(item: LibraryItem, key: "pages" | "seasons") {
  const value = Number(itemDetails(item)[key]);
  return Number.isInteger(value) && value > 0 ? value : null;
}

/** How far through a book (0–100), when it can be worked out. */
export function bookPercent(item: LibraryItem): number | null {
  if (item.status === "completed") return 100;
  const { page, percent } = itemProgress(item);
  if (percent !== null) return percent;
  const pages = detailNumber(item, "pages");
  if (page !== null && pages) return Math.min(100, Math.round((page / pages) * 100));
  return null;
}

/** "S2 · E5", "Season 2", "p. 120 of 352" or "40%"; null when nothing is tracked. */
export function progressLabel(item: LibraryItem, long = false): string | null {
  const { season, episode, page, percent } = itemProgress(item);
  if (item.type === "tv_show") {
    if (season !== null && episode !== null) {
      return long ? `Season ${season}, episode ${episode}` : `S${season} · E${episode}`;
    }
    if (season !== null) return `Season ${season}`;
    if (episode !== null) return long ? `Episode ${episode}` : `E${episode}`;
    return null;
  }
  if (item.type === "book") {
    if (page !== null) {
      const pages = detailNumber(item, "pages");
      return pages ? `p. ${page} of ${pages}` : `Page ${page}`;
    }
    if (percent !== null) return `${percent}%`;
  }
  return null;
}

/** The episode after the one they're on, or the very first. */
export function nextEpisode(item: Pick<LibraryItem, "metadata">) {
  const { season, episode } = itemProgress(item);
  return { season: season ?? 1, episode: (episode ?? 0) + 1 };
}

/** First platform listed for a game ("PC, PlayStation 5" → "PC"). */
export function primaryPlatform(item: LibraryItem) {
  const platform = itemDetails(item).platform;
  if (typeof platform !== "string") return null;
  const parts = platform
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  return parts.length > 1 ? `${parts[0]} +${parts.length - 1}` : parts[0];
}
