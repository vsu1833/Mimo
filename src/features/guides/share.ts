import { itemFacts } from "@/features/library/item-facts";
import { itemImage, originalFile, type LibraryItem } from "@/features/library/types";
import type { SaveGuideInput } from "./schema";
import type { CollectionShare, OwnGuideEntry, OwnWork, ShareThing } from "./types";

/**
 * Choosing what others see in a collection. Pure, for the windows and the
 * actions behind them alike.
 */

/** Things got ready per request: each may need its picture copied. */
export const SHARE_BATCH = 12;

/** Something the person made or wrote, rather than found. */
export function ownWork(item: LibraryItem): OwnWork | null {
  if (item.type === "note") return "note";
  return originalFile(item) && !item.originalUrl ? "file" : null;
}

/** What stands for something in public: its post, or what's in a collection of its owner's. */
export const standsFor = (item: LibraryItem) => item.publication?.id ?? item.pickId ?? null;

/** How something is recognized in a list of things to choose from. */
export const looksOf = (item: LibraryItem) => ({
  image: itemImage(item),
  line: itemFacts(item).join(" · ") || null,
  own: ownWork(item),
});

export const toShareThing = (item: LibraryItem, shared: boolean): ShareThing => ({
  itemId: item.id,
  title: item.title,
  type: item.type,
  ...looksOf(item),
  posted: item.publication?.status === "published",
  shared,
});

/**
 * What's ticked when its owner starts choosing: what others see now. A smart
 * collection shows nothing by itself, so that one starts with what's in
 * Community already.
 */
export function startingChoice({ kind, things }: Pick<CollectionShare, "kind" | "things">) {
  const now = things.filter((thing) => thing.shared);
  const start = kind === "smart" && !now.length ? things.filter((thing) => thing.posted) : now;
  return start.map((thing) => thing.itemId);
}

/** What "Choose all" ticks. What the person wrote or made takes a tick of its own. */
export const allButOwn = (things: ShareThing[]) =>
  things.filter((thing) => !thing.own).map((thing) => thing.itemId);

/**
 * What others see in a collection: what was there and stays, where it was and
 * with its note, and what's new, where it stands in the collection's own order.
 * (Like `private.show_in_collection` in the database.)
 */
export function shareEntries(
  current: Pick<OwnGuideEntry, "id" | "publicationId" | "sectionId" | "note">[],
  /** What stands for each chosen thing in public, in the collection's order. */
  chosen: string[],
  /** Entries that stay although they aren't in its owner's own list. */
  keep: string[],
  newId: () => string,
): SaveGuideInput["entries"] {
  const place = new Map([...new Set(chosen)].map((id, index) => [id, index]));
  const kept = new Set(keep);
  const entries = current
    .filter((entry) => kept.has(entry.id) || place.has(entry.publicationId ?? ""))
    .map(({ id, publicationId, sectionId, note }) => ({ id, publicationId, sectionId, note }));
  const there = new Set(entries.map((entry) => entry.publicationId));
  for (const [publicationId, index] of place) {
    if (there.has(publicationId)) continue;
    const next = entries.findIndex(
      (entry) => !entry.sectionId && (place.get(entry.publicationId ?? "") ?? -1) > index,
    );
    entries.splice(next < 0 ? entries.length : next, 0, {
      id: newId(),
      publicationId,
      sectionId: null,
      note: null,
    });
  }
  return entries;
}
