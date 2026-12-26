import {
  experienceOf,
  type Experience,
  type ItemStatus,
  type ItemType,
  type LibraryType,
} from "@/features/library/item-types";
import { RATING_MAX } from "@/lib/rating";

/** How each kind of thing is talked about once someone has been through it. */
export const TAKE_WORDS: Record<
  LibraryType,
  {
    /** In front of the date. */
    on: string;
    /** What an empty review asks. */
    ask: string;
    /** What others are told about how far its author got. */
    did: Partial<Record<Experience, string>>;
  }
> = {
  movie: {
    on: "Watched on",
    ask: "What did you think of it?",
    did: { completed: "that you watched it" },
  },
  tv_show: {
    on: "Finished on",
    ask: "What do you think of it?",
    did: {
      in_progress: "that you’re watching it",
      completed: "that you finished it",
      dropped: "that you dropped it",
    },
  },
  book: {
    on: "Finished on",
    ask: "What do you think of it?",
    did: {
      in_progress: "that you’re reading it",
      completed: "that you finished it",
      dropped: "that you dropped it",
    },
  },
  game: {
    on: "Finished on",
    ask: "What do you think of it?",
    did: {
      in_progress: "that you’re playing it",
      completed: "that you finished it",
      dropped: "that you dropped it",
    },
  },
  place: {
    on: "Visited on",
    ask: "How was it?",
    did: { completed: "that you’ve been there" },
  },
  recipe: {
    on: "Cooked on",
    ask: "How did it turn out?",
    did: { completed: "that you’ve cooked it" },
  },
};

export const reviewQuestion = (type: ItemType) =>
  type in TAKE_WORDS ? TAKE_WORDS[type as LibraryType].ask : "What do you think of it?";

/** "a", "a and b", "a, b and c" */
function listed(parts: string[]) {
  return parts.length < 2
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * Exactly what becomes public when a review is shared, in one sentence; null
 * while there's nothing to share yet. `shown` is what the author chose for a
 * post that exists already.
 */
export function whatOthersSee(
  type: ItemType,
  mine: { status: ItemStatus; rating: number | null; review: boolean },
  shown: { rating: boolean; experience: boolean } = { rating: true, experience: true },
) {
  if (!mine.review && !mine.rating) return null;
  const experience = shown.experience ? experienceOf(type, mine.status) : null;
  const did =
    experience && type in TAKE_WORDS ? TAKE_WORDS[type as LibraryType].did[experience] : null;
  const parts = [
    mine.review ? "your review" : null,
    mine.rating && shown.rating ? `your rating (${mine.rating}/${RATING_MAX})` : null,
    did,
  ].filter((part): part is string => Boolean(part));
  const it = type === "quote" ? "the quote itself" : "its name and picture";
  return parts.length ? `Everyone sees ${listed(parts)}, with ${it}.` : `Everyone sees ${it}.`;
}
