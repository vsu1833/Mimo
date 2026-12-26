import {
  Barcode,
  BookOpen,
  CalendarDays,
  Clapperboard,
  Code2,
  Gamepad2,
  Layers,
  Library,
  Link2,
  PenLine,
  Star,
  Tv,
  type LucideIcon,
} from "lucide-react";
import type { ItemDetails } from "@/features/library/details";
import type { MediaType } from "@/features/library/tracker-schema";
import type { About } from "@/features/lookup/about/types";
import { runtimeLabel } from "@/features/lookup/parse";
import { formatFullDate } from "@/lib/format";

/** A line about it. With an address, it leads to a page elsewhere. */
export interface FactRow {
  icon: LucideIcon;
  text: string;
  href?: string;
}

export interface MediaFacts {
  /** What's worth knowing first, for the line under its name. */
  brief: string[];
  rows: FactRow[];
  genres: string[];
}

const RELEASED: Record<MediaType, string> = {
  movie: "Released",
  tv_show: "First shown",
  book: "Published",
  game: "Released",
};

const count = (number: string, one: string) => `${number} ${number === "1" ? one : `${one}s`}`;

/**
 * What's known about a film, show, book or game: the details kept with it,
 * which anyone can correct, and what public sources add to them. Where the two
 * differ, what's kept with it counts.
 */
export function mediaFacts(
  type: MediaType,
  details: ItemDetails,
  about: About | null,
  elsewhere: { name: string; url: string } | null,
): MediaFacts {
  const said = (key: string) => {
    const value = details[key];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  const genres = (said("genre") ?? "")
    .split(",")
    .map((genre) => genre.trim())
    .filter(Boolean);

  // The exact day belongs to the year that's kept with it, or to none.
  const kept = said("year");
  const day = about?.released && (!kept || about.released.startsWith(kept)) ? about.released : null;
  const year = kept ?? day?.slice(0, 4) ?? null;
  const [best, ...others] = about?.scores ?? [];
  const score = best ? `${best.by} ${best.score}` : null;
  const minutes = said("runtime") ?? runtimeLabel(about?.minutes);
  const seasons = said("seasons");
  const author = said("author");

  const brief = {
    movie: [year, genres[0], score, minutes],
    tv_show: [year, genres[0], score, seasons && count(seasons, "season")],
    book: [author, year, genres[0]],
    game: [year, genres[0], score],
  }[type];

  const released: FactRow | null = day
    ? { icon: CalendarDays, text: `${RELEASED[type]} on ${formatFullDate(day)}` }
    : kept
      ? { icon: CalendarDays, text: `${RELEASED[type]} in ${kept}` }
      : null;
  const line = (icon: LucideIcon, before: string, key: string): FactRow | null => {
    const value = said(key);
    return value ? { icon, text: `${before} ${value}`.trim() } : null;
  };
  const publisher = said("publisher");
  const pages = said("pages");

  const rows = {
    movie: [released, line(Clapperboard, "Directed by", "director")],
    tv_show: [
      released,
      about?.network ? { icon: Tv, text: `Made for ${about.network}` } : null,
      about?.minutes
        ? { icon: Layers, text: `About ${runtimeLabel(about.minutes)} an episode` }
        : null,
      line(Clapperboard, "Created by", "creator"),
    ],
    book: [
      line(PenLine, "Written by", "author"),
      publisher
        ? { icon: Library, text: `Published by ${publisher}${kept ? `, ${kept}` : ""}` }
        : released,
      pages ? { icon: BookOpen, text: count(pages, "page") } : null,
      line(Barcode, "ISBN", "isbn"),
    ],
    game: [released, line(Code2, "Developed by", "developer"), line(Gamepad2, "For", "platform")],
  }[type];
  const scored = others.length || (best && type === "book") ? (about?.scores ?? []) : [];

  return {
    brief: brief.filter((one): one is string => Boolean(one)),
    rows: [
      ...rows.filter((row) => row !== null),
      ...(scored.length
        ? [{ icon: Star, text: scored.map(({ by, score }) => `${score} on ${by}`).join(", ") }]
        : []),
      ...[...(about?.links ?? []), ...(elsewhere ? [elsewhere] : [])]
        .filter(({ name }, at, all) => all.findIndex((one) => one.name === name) === at)
        .map(({ name, url }) => ({ icon: Link2, text: name, href: url })),
    ],
    genres,
  };
}
