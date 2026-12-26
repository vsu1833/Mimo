import {
  FileText,
  Image as ImageIcon,
  Link2,
  Quote,
  StickyNote,
  type LucideIcon,
} from "lucide-react";
import { itemTypeMeta } from "@/features/library/item-types";
import { LOOKUP_SOURCES } from "@/features/lookup/types";
import { FIND_TYPES } from "./suggest";
import type { AddType, FindType } from "./types";

/** How each type is worded while searching and saving. */
export const FIND_KINDS: Record<
  FindType,
  {
    noun: string;
    plural: string;
    /** What someone could type… */
    example: string;
    /** …and what else would find it. */
    orElse?: string;
    icon: LucideIcon;
  }
> = {
  movie: {
    noun: "movie",
    plural: "Movies",
    example: "3 Idiots",
    icon: itemTypeMeta.movie.icon,
  },
  tv_show: {
    noun: "TV show",
    plural: "TV shows",
    example: "Breaking Bad",
    icon: itemTypeMeta.tv_show.icon,
  },
  book: {
    noun: "book",
    plural: "Books",
    example: "Project Hail Mary",
    orElse: ", or its author",
    icon: itemTypeMeta.book.icon,
  },
  game: {
    noun: "game",
    plural: "Games",
    example: "Hollow Knight",
    icon: itemTypeMeta.game.icon,
  },
  recipe: {
    noun: "recipe",
    plural: "Recipes",
    example: "Butter chicken",
    icon: itemTypeMeta.recipe.icon,
  },
  place: {
    noun: "place",
    plural: "Places",
    example: "Eater's Den, Vasco da Gama",
    icon: itemTypeMeta.place.icon,
  },
};

export const ADD_KINDS: Record<AddType, { label: string; title: string; icon: LucideIcon }> = {
  link: { label: "Link", title: "Save a link", icon: Link2 },
  note: { label: "Note", title: "Write a note", icon: StickyNote },
  quote: { label: "Quote", title: "Keep a quote", icon: Quote },
  image: { label: "Image", title: "Save an image", icon: ImageIcon },
  pdf: { label: "PDF", title: "Save a PDF", icon: FileText },
};

export { FIND_TYPES };

const PLACE_SOURCES = [
  { name: "OpenStreetMap", url: "https://www.openstreetmap.org/copyright" },
  { name: "Overture Maps", url: "https://docs.overturemaps.org/attribution/" },
];

/** Where each type is asked for while typing, to be connected to a little ahead. */
const HOSTS: Record<FindType, string[]> = {
  movie: ["https://en.wikipedia.org"],
  tv_show: ["https://api.tvmaze.com", "https://en.wikipedia.org"],
  book: ["https://openlibrary.org"],
  game: ["https://en.wikipedia.org"],
  recipe: ["https://en.wikibooks.org"],
  place: ["https://photon.komoot.io"],
};
export const hostsOf = (type: FindType | "all") => [
  ...new Set((type === "all" ? FIND_TYPES : [type]).flatMap((one) => HOSTS[one])),
];

/** Who gets the credit for what's listed, each named once. */
export function sourcesOf(type: FindType | "all") {
  const types = type === "all" ? FIND_TYPES : [type];
  const all = types.flatMap((one) => (one === "place" ? PLACE_SOURCES : [LOOKUP_SOURCES[one]]));
  return [...new Map(all.map((source) => [source.name, source])).values()];
}
