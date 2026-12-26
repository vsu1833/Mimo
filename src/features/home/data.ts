import "server-only";
import { cookies } from "next/headers";
import {
  getTypeCounts,
  listItems,
  listNewestCollections,
  type CollectionSummary,
} from "@/features/library/data";
import type { ItemType } from "@/features/library/item-types";
import { LONG_TYPES } from "@/features/library/shelves";
import { defaultListParams } from "@/features/library/query";
import type { LibraryItem } from "@/features/library/types";
import { getSessionUser } from "@/features/profile/data";
import { getProfileCounts } from "@/features/social/data";
import { STARTED_COOKIE } from "./get-started";

export interface HomeData {
  /** The newest saves. */
  recent: LibraryItem[];
  /** How many there are of each type, leaving out the archive and Trash. */
  counts: Partial<Record<ItemType, number>>;
  /** Shows, books and games someone is in the middle of. */
  underWay: LibraryItem[];
  collections: CollectionSummary[];
  /** What a newcomer has done so far; null once there's no need to say. */
  started: { save: boolean; collection: boolean; follow: boolean } | null;
}

const RECENT = 12;
const UNDER_WAY = 4;
const COLLECTIONS = 4;
/** With more saves than this, nobody needs telling how it works. */
const NEWCOMER_SAVES = 12;

/** Everything on Home, asked for at once. */
export async function getHome(): Promise<HomeData> {
  const [recent, underWay, counts, collections, cookieStore] = await Promise.all([
    listItems({ state: "active" }, defaultListParams, {}, { limit: RECENT, offset: 0 }),
    listItems(
      { state: "active", types: LONG_TYPES },
      { ...defaultListParams, progress: "active", sort: "updated" },
      {},
      { limit: UNDER_WAY, offset: 0 },
    ),
    getTypeCounts("active"),
    listNewestCollections(COLLECTIONS),
    cookies(),
  ]);

  let started: HomeData["started"] = null;
  const user = await getSessionUser();
  if (user && !cookieStore.has(STARTED_COOKIE) && recent.total <= NEWCOMER_SAVES) {
    const steps = {
      save: recent.total > 0,
      collection: collections.length > 0,
      follow: (await getProfileCounts(user.id)).following > 0,
    };
    if (Object.values(steps).includes(false)) started = steps;
  }

  return {
    recent: recent.items,
    counts,
    underWay: underWay.items,
    collections,
    started,
  };
}
