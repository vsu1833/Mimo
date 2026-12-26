import "server-only";
import { createClient } from "@/lib/supabase/server";
import { IMAGE_COLUMNS, listItems, requireUserId, rowImage } from "./data";
import { LIBRARY_TYPES, type LibraryType } from "./item-types";
import { defaultListParams } from "./query";
import { LONG_TYPES, type Shelf, type ShelfCounts, type Shelves } from "./shelves";
import { ITEM_COLUMNS, toLibraryItem } from "./types";

const COVERS = 4;
const UNDER_WAY = 8;
const NEXT = 8;
const LATELY = 6;

const NONE: ShelfCounts = { total: 0, planned: 0, current: 0, finished: 0 };

/** Someone's library at a glance: its shelves, and where they are with what's on them. */
export async function getShelves(): Promise<Shelves> {
  const [counts, covers, underWay, next, lately] = await Promise.all([
    shelfCounts(),
    newestCovers(),
    listItems(
      { state: "active", types: LONG_TYPES },
      { ...defaultListParams, progress: "active", sort: "updated" },
      {},
      { limit: UNDER_WAY, offset: 0 },
    ),
    listItems(
      { state: "active", types: LIBRARY_TYPES },
      { ...defaultListParams, progress: "queued" },
      {},
      { limit: NEXT, offset: 0 },
    ),
    finishedLately(),
  ]);
  const shelves = LIBRARY_TYPES.map((type): Shelf => ({
    type,
    counts: counts.get(type) ?? NONE,
    covers: covers.get(type) ?? [],
  }));
  return { shelves, underWay: underWay.items, next: next.items, lately };
}

async function shelfCounts() {
  await requireUserId();
  const supabase = await createClient();
  // The view runs with the caller's permissions, so it only counts their items.
  const { data, error } = await supabase
    .from("library_type_counts")
    .select("type, active, planned, current, finished")
    .in("type", [...LIBRARY_TYPES]);
  if (error) throw new Error(`Couldn't load your library: ${error.message}`);
  return new Map(
    (data ?? []).map((row) => [
      row.type as LibraryType,
      {
        total: Number(row.active ?? 0),
        planned: Number(row.planned ?? 0),
        current: Number(row.current ?? 0),
        finished: Number(row.finished ?? 0),
      },
    ]),
  );
}

/** Pictures of the newest saves on each shelf. */
async function newestCovers() {
  await requireUserId();
  const supabase = await createClient();
  // Runs with the caller's permissions, so these are only theirs.
  const { data, error } = await supabase
    .rpc("newest_of_each", {
      p_types: [...LIBRARY_TYPES],
      // A few more than are shown, as some may have no picture.
      p_each: COVERS * 3,
    })
    .select(`type, created_at, ${IMAGE_COLUMNS}`)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw new Error(`Couldn't load your library: ${error.message}`);
  const covers = new Map<string, string[]>();
  for (const row of data) {
    const image = rowImage(row);
    const shown = covers.get(row.type) ?? [];
    if (image && shown.length < COVERS) covers.set(row.type, [...shown, image]);
  }
  return covers;
}

async function finishedLately() {
  const userId = await requireUserId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select(ITEM_COLUMNS)
    .eq("user_id", userId)
    .in("type", [...LIBRARY_TYPES])
    .eq("status", "completed")
    .is("deleted_at", null)
    .is("archived_at", null)
    .order("completed_on", { ascending: false, nullsFirst: false })
    .order("updated_at", { ascending: false })
    .limit(LATELY);
  if (error) throw new Error(`Couldn't load your library: ${error.message}`);
  return (data ?? []).map(toLibraryItem);
}
