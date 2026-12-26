import type { MediaType } from "@/features/library/tracker-schema";

/** How each tracked kind is worded and which details its page shows. */
export interface MediaConfig {
  noun: string;
  /** The Library section it lives in. */
  section: string;
  /** Detail used for the line under the title, and how it's introduced. */
  byline: { key: string; prefix: string } | null;
  /** Details listed on the page, in order. */
  facts: { key: string; label: string }[];
  notesPlaceholder: string;
}

export const MEDIA_CONFIG: Record<MediaType, MediaConfig> = {
  movie: {
    noun: "movie",
    section: "Movies",
    byline: { key: "director", prefix: "Directed by" },
    facts: [
      { key: "year", label: "Released" },
      { key: "runtime", label: "Runtime" },
      { key: "genre", label: "Genre" },
      { key: "director", label: "Director" },
      { key: "cast", label: "Cast" },
    ],
    notesPlaceholder: "Who told you about it, where to stream it…",
  },
  tv_show: {
    noun: "show",
    section: "TV shows",
    byline: { key: "creator", prefix: "Created by" },
    facts: [
      { key: "year", label: "First aired" },
      { key: "seasons", label: "Seasons" },
      { key: "genre", label: "Genre" },
      { key: "creator", label: "Created by" },
      { key: "cast", label: "Cast" },
    ],
    notesPlaceholder: "Where to watch it, who to watch it with…",
  },
  book: {
    noun: "book",
    section: "Books",
    byline: { key: "author", prefix: "by" },
    facts: [
      { key: "author", label: "Author" },
      { key: "publisher", label: "Publisher" },
      { key: "year", label: "Published" },
      { key: "pages", label: "Pages" },
      { key: "genre", label: "Genre" },
      { key: "isbn", label: "ISBN" },
    ],
    notesPlaceholder: "Passages to remember, who told you about it, who borrowed it…",
  },
  game: {
    noun: "game",
    section: "Games",
    byline: { key: "developer", prefix: "by" },
    facts: [
      { key: "platform", label: "Platforms" },
      { key: "developer", label: "Developer" },
      { key: "year", label: "Released" },
      { key: "genre", label: "Genre" },
    ],
    notesPlaceholder: "Where you left off, tips, who to play it with…",
  },
};
