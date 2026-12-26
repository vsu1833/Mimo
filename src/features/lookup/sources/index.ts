import type { LookupSource, LookupType } from "../types";
import { openLibrary } from "./open-library";
import { tvmaze } from "./tvmaze";
import { cookbook, wikipedia } from "./wiki";

/** Who is asked for each type. They are sent only the words typed. */
export const SOURCES: Record<LookupType, LookupSource> = {
  movie: wikipedia("movie"),
  tv_show: tvmaze,
  book: openLibrary,
  game: wikipedia("game"),
  recipe: cookbook,
};
