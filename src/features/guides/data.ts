import "server-only";
import { cache } from "react";
import { listItems, getCollection } from "@/features/library/data";
import { collectionDefaultSort, collectionScope } from "@/features/library/organize";
import { PAGE_SIZE, parseListParams } from "@/features/library/query";
import { getSessionUser } from "@/features/profile/data";
import { PUBLIC_COLUMNS } from "@/features/publishing/data";
import { toPublicRecommendation, type PublicRecommendation } from "@/features/publishing/types";
import { inBatches } from "@/lib/in-batches";
import { createClient } from "@/lib/supabase/server";
import { GUIDE_ENTRIES_MAX, guideIdSchema, guideSlugSchema } from "./schema";
import { looksOf, standsFor, toShareThing } from "./share";
import {
  toGuideEntry,
  toGuideSection,
  toGuideSource,
  toGuideSummary,
  toOwnGuideEntry,
  toOwnGuideSummary,
  type CollectionShare,
  type GuideSort,
  type GuideSource,
  type GuideSummary,
  type OwnGuide,
  type PublicGuide,
} from "./types";

/**
 * What others see in collections. Public reads use the viewer's session (so
 * blocking applies) and the `public_guide*` views (collections that are public
 * now, what their owners show in them, allow-listed columns). Owner reads use
 * the session, so Row Level Security limits them to the signed-in user's own.
 */

export const GUIDES_PAGE = 12;

export const GUIDE_COLUMNS =
  "id, slug, title, description, published_at, updated_at, author_username, author_display_name, author_avatar_path, cover_version, cover_width, cover_height, cover_media_id, entry_count, like_count, preview_ids";
/** What can be seen inside a public collection, and whether it's only there. */
const SHOWN_COLUMNS = `${PUBLIC_COLUMNS}, only_here` as const;
const ENTRY_COLUMNS = `entry_id, guide_id, section_id, position, note, ${SHOWN_COLUMNS}` as const;
const OWN_GUIDE_COLUMNS =
  "id, slug, title, description, kind, visibility, published_at, created_at, updated_at, revision, cover_version, cover_width, cover_height, cover_publication_id, cover_media_id, total_count, entry_count, own_count, undecided_count, preview_ids";
const OWN_ENTRY_COLUMNS =
  `${ENTRY_COLUMNS}, publication_id, own_title, own_type, own_status, in_trash, own_item_id` as const;

/** A public collection as its card shows it, or null (private, deleted, unknown). */
export const getGuideSummary = cache(async (slug: string): Promise<GuideSummary | null> => {
  if (!guideSlugSchema.safeParse(slug).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_guides")
    .select(GUIDE_COLUMNS)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load that collection: ${error.message}`);
  return data ? toGuideSummary(data) : null;
});

/** A public collection with what others see in it, or null. */
export async function getPublicGuide(slug: string): Promise<PublicGuide | null> {
  const guide = await getGuideSummary(slug);
  if (!guide) return null;
  const supabase = await createClient();
  const [sections, entries] = await Promise.all([
    supabase
      .from("public_guide_sections")
      .select("id, title, description")
      .eq("guide_id", guide.id)
      .order("position"),
    supabase
      .from("public_guide_entries")
      .select(ENTRY_COLUMNS)
      .eq("guide_id", guide.id)
      .order("position"),
  ]);
  if (sections.error || entries.error) {
    throw new Error(`Couldn't load that collection: ${(sections.error ?? entries.error)!.message}`);
  }
  return {
    ...guide,
    sections: sections.data.flatMap((row) => toGuideSection(row) ?? []),
    entries: entries.data.flatMap((row) => toGuideEntry(row) ?? []),
  };
}

export interface GuidePage {
  guides: GuideSummary[];
  hasMore: boolean;
}

export interface GuideFilter {
  /** Only this person's: all of their public collections, also ones with nothing to see in yet. */
  username?: string | null;
  /** "popular": most likes on the recommendations inside, then newest. */
  sort?: GuideSort;
  offset?: number;
  limit?: number;
}

/** Public collections, newest first by default. */
export async function listPublicGuides(filter: GuideFilter = {}): Promise<GuidePage> {
  if (filter.username && !/^[a-z0-9_]{3,30}$/.test(filter.username)) {
    return { guides: [], hasMore: false };
  }
  const limit = filter.limit ?? GUIDES_PAGE;
  const offset = Math.min(Math.max(filter.offset ?? 0, 0), 10000);
  const supabase = await createClient();
  const all = supabase.from("public_guides").select(GUIDE_COLUMNS);
  let request = filter.username
    ? all.eq("author_username", filter.username)
    : all.gt("entry_count", 0);
  if (filter.sort === "popular") request = request.order("like_count", { ascending: false });
  const { data, error } = await request
    .order("published_at", { ascending: false })
    .order("id")
    .range(offset, offset + limit); // one extra row tells whether there's more
  if (error) throw new Error(`Couldn't load collections: ${error.message}`);
  const guides = (data ?? []).flatMap((row) => toGuideSummary(row) ?? []);
  return { guides: guides.slice(0, limit), hasMore: guides.length > limit };
}

/** How many public collections someone has, which is how many their profile shows. */
export async function countPublicGuides(username: string): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("public_guides")
    .select("id", { count: "exact", head: true })
    .eq("author_username", username);
  if (error) throw new Error(`Couldn't load collections: ${error.message}`);
  return count ?? 0;
}

/**
 * What others see in one of the signed-in user's collections, or would if it
 * were public. Null when it isn't theirs.
 */
export async function getOwnGuide(id: string): Promise<OwnGuide | null> {
  const user = await getSessionUser();
  if (!user || !guideIdSchema.safeParse(id).success) return null;
  const supabase = await createClient();
  const [guide, sections, entries] = await Promise.all([
    supabase.from("own_guides").select(OWN_GUIDE_COLUMNS).eq("id", id).maybeSingle(),
    supabase
      .from("guide_sections")
      .select("id, title, description")
      .eq("guide_id", id)
      .order("position"),
    supabase
      .from("own_guide_entries")
      .select(OWN_ENTRY_COLUMNS)
      .eq("guide_id", id)
      .order("position"),
  ]);
  const error = guide.error ?? sections.error ?? entries.error;
  if (error) throw new Error(`Couldn't load that collection: ${error.message}`);
  if (!guide.data) return null;
  const own = toOwnGuideSummary(guide.data);
  const contents = (entries.data ?? []).map(toOwnGuideEntry);
  return {
    ...own,
    // A cover that was chosen in the library is one of the things in it.
    coverPublicationId:
      own.coverPublicationId ??
      (own.cover &&
        contents.find(({ recommendation }) => recommendation?.cover?.src === own.cover?.src)
          ?.publicationId) ??
      null,
    sections: (sections.data ?? []).flatMap((row) => toGuideSection(row) ?? []),
    entries: contents,
  };
}

/** What others see of a collection, for its owner's own page of it. */
export interface Audience {
  /** Ids of what others see in it (see `standsFor`). */
  seen: string[];
  /** Posts in it that its owner's library doesn't hold: mostly other people's. */
  posts: PublicRecommendation[];
}

export async function readAudience(id: string): Promise<Audience> {
  const entries = (await getOwnGuide(id))?.entries ?? [];
  return {
    seen: entries.flatMap((entry) => entry.recommendation?.id ?? []),
    posts: entries.flatMap(({ recommendation, saved }) =>
      recommendation && !saved ? recommendation : [],
    ),
  };
}

/** Posts and picks by id, as others see them in a collection. */
async function shownByIds(ids: string[]) {
  const found = new Map<string, PublicRecommendation>();
  if (!ids.length) return found;
  const supabase = await createClient();
  const pages = await Promise.all(
    inBatches(ids).map((batch) =>
      supabase.from("guide_recommendations").select(SHOWN_COLUMNS).in("id", batch),
    ),
  );
  for (const { data, error } of pages) {
    if (error) throw new Error(`Couldn't load what you've shared: ${error.message}`);
    for (const row of data) {
      const recommendation = toPublicRecommendation(row);
      if (recommendation) found.set(recommendation.id, recommendation);
    }
  }
  return found;
}

/** As much of a collection as others can be shown. */
async function sourceItems(collectionId: string) {
  const collection = await getCollection(collectionId);
  if (!collection) return null;
  const params = parseListParams({}, collectionDefaultSort(collection.kind));
  const { items, hasMore } = await listItems(
    collectionScope(collection.kind),
    { ...params, page: Math.ceil(GUIDE_ENTRIES_MAX / PAGE_SIZE) },
    collection.kind === "smart"
      ? { rules: collection.rules ?? {} }
      : { collectionId: collection.id },
  );
  return {
    collection,
    items: items.slice(0, GUIDE_ENTRIES_MAX),
    more: hasMore || items.length > GUIDE_ENTRIES_MAX,
  };
}

/** What's in a collection, for its owner to choose from while arranging it. */
export async function listGuideSource(
  collectionId: string,
): Promise<{ saves: GuideSource[]; hasMore: boolean }> {
  const source = await sourceItems(collectionId);
  if (!source) return { saves: [], hasMore: false };
  const shown = await shownByIds(source.items.flatMap((item) => standsFor(item) ?? []));
  return {
    saves: source.items.map((item) =>
      toGuideSource(item, shown.get(standsFor(item) ?? "") ?? null, looksOf(item)),
    ),
    hasMore: source.more,
  };
}

/**
 * Everything in a collection, and what of it others see. Null when it isn't the
 * signed-in person's.
 */
export async function getCollectionShare(collectionId: string): Promise<CollectionShare | null> {
  const [source, guide] = await Promise.all([sourceItems(collectionId), getOwnGuide(collectionId)]);
  if (!source || !guide) return null;
  const { collection, items, more } = source;
  const { entries } = guide;
  const here = new Set(items.flatMap((item) => standsFor(item) ?? []));
  const visible = new Set(entries.flatMap((entry) => entry.recommendation?.id ?? []));
  const elsewhere = entries.filter(({ publicationId }) => !here.has(publicationId ?? ""));
  return {
    id: collection.id,
    name: collection.name,
    slug: collection.slug,
    kind: collection.kind,
    revision: guide.revision,
    things: items.map((item) => toShareThing(item, visible.has(standsFor(item) ?? ""))),
    others: elsewhere.flatMap(({ id, recommendation, ownTitle }) =>
      recommendation
        ? {
            entryId: id,
            title: recommendation.title,
            type: recommendation.type,
            image: recommendation.cover?.src ?? null,
            by: ownTitle === null ? recommendation.author.displayName : null,
          }
        : [],
    ),
    hidden: elsewhere.flatMap(({ id, recommendation }) => (recommendation ? [] : id)),
    more,
  };
}

const SEARCH_PAGE = 24;

/** Published recommendations to add: the user's own, or anyone's. */
export async function searchRecommendations(options: {
  query: string;
  mine: boolean;
  offset: number;
}): Promise<{ recommendations: PublicRecommendation[]; hasMore: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("search_recommendations", {
      p_query: options.query,
      p_mine: options.mine,
      p_offset: options.offset,
      p_limit: SEARCH_PAGE + 1,
    })
    .select(PUBLIC_COLUMNS);
  if (error) throw new Error(`Couldn't search recommendations: ${error.message}`);
  const recommendations = (data ?? []).flatMap((row) => toPublicRecommendation(row) ?? []);
  return {
    recommendations: recommendations.slice(0, SEARCH_PAGE),
    hasMore: recommendations.length > SEARCH_PAGE,
  };
}
