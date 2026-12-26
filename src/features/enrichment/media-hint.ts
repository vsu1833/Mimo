import type { ItemType } from "@/features/library/item-types";

/**
 * A cautious guess from a video's title alone, used when there's no AI:
 * "Dune: Part Two | Official Trailer" is a film, "… Gameplay Trailer" a game,
 * "Season 2 Official Trailer" a show. Anything less clear stays a video.
 */
const TRAILER = /\b(official|teaser|final|main|new)?\s*trailer\b/i;
const GAME =
  /\b(game ?play|launch trailer|reveal trailer|video ?game|ps[45]|playstation|xbox|nintendo|switch 2|steam|early access|dlc)\b/i;
const SHOW = /\b(season \d+|series|limited series|miniseries|netflix series|episode)\b/i;

export function mediaHintFromTitle(title: string | null | undefined): ItemType | null {
  if (!title || !TRAILER.test(title)) return null;
  if (GAME.test(title)) return "game";
  if (SHOW.test(title)) return "tv_show";
  return "movie";
}

/** Open Graph types for films and series (`video.movie`, `video.tv_show`…). */
export function mediaHintFromOgType(ogType: string): ItemType | null {
  if (ogType === "video.movie") return "movie";
  if (ogType === "video.tv_show" || ogType === "video.episode") return "tv_show";
  if (ogType === "books.book" || ogType === "book") return "book";
  return null;
}
