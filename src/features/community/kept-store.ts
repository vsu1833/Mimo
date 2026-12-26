import { useSyncExternalStore } from "react";
import type { PublicRecommendation } from "@/features/publishing/types";
import { keepAs, type OwnCopy } from "./types";

/**
 * What the reader has added from posts since the page was made, so that every
 * post about the same thing says so at once.
 */
interface Kept {
  copy: OwnCopy;
  /** The server's time when it was added; null while it's being added. */
  at: number | null;
}

const kept = new Map<string, Kept>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** What a post says about the thing it's about. */
export type AboutPost = Pick<
  PublicRecommendation,
  "type" | "title" | "description" | "sourceUrl" | "details"
>;

/** What tells two things of one kind and name apart. */
function tellsApart({ type, sourceUrl, details }: AboutPost) {
  if (type === "recipe") return sourceUrl;
  const said = details[type === "book" ? "author" : type === "place" ? "city" : "year"];
  if (typeof said !== "string") return null;
  return type === "book" || type === "place" ? said : said.slice(0, 4);
}

/**
 * What a post is about: two posts about one film have the same key, and no two
 * films do. The database decides it the same way (`own_copies`), only less
 * strictly, so at worst a post doesn't say so before the page is read again.
 */
export function aboutKey(post: AboutPost) {
  const { type, title, description, sourceUrl } = post;
  const about =
    type === "quote"
      ? [type, description ?? title]
      : keepAs(post) === "link"
        ? ["link", sourceUrl]
        : [type, title, tellsApart(post)];
  return about.map((part) => part?.trim().toLowerCase() ?? "").join("|");
}

export function useKept(about: string) {
  return useSyncExternalStore(
    subscribe,
    () => kept.get(about),
    () => undefined,
  );
}

/** Null takes it back, when it couldn't be added after all. */
export function setKept(about: string, value: Kept | null) {
  if (value) kept.set(about, value);
  else kept.delete(about);
  for (const listener of listeners) listener();
}
