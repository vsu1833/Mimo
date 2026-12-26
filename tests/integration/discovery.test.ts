import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ITEM_TYPES, type ItemType } from "@/features/library/item-types";
import { adminClient, anonClient, deleteUser, signedInUser, uniqueUsername } from "./helpers";

/**
 * Stage 14: Explore's reads against the local database as real users. The
 * app's own data functions and actions run here (only the request context is
 * stubbed). The database also holds other people's recommendations, so most
 * checks search for a word only this run uses.
 */

const session = vi.hoisted(() => ({
  user: null as { id: string; client: unknown } | null,
}));

vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {} }));
// What's done once the answer is sent (tidying up) is tested in shared-collections.test.ts.
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/navigation", () => ({ redirect: () => {}, unstable_rethrow: () => {} }));
vi.mock("@/lib/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "http://localhost:3001" },
  getSupabaseConfig: () => ({ url: process.env.TEST_SUPABASE_URL!, publishableKey: "unused" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => session.user?.client ?? anonClient(),
  createAnonymousClient: async () => anonClient(),
}));
vi.mock("@/features/profile/data", () => ({
  getSessionUser: async () => session.user,
  getViewer: async () => session.user && { id: session.user.id, onboarded: true, interests: [] },
}));

const discovery = await import("@/features/discovery/data");
const actions = await import("@/features/discovery/actions");
const { NO_FILTERS } = await import("@/features/discovery/filters");
const { discoverPeople } = await import("@/features/social/data");
const { loadPeople, setFollowing } = await import("@/features/social/actions");
const { setLiked } = await import("@/features/engagement/actions");
const guides = await import("@/features/guides/actions");
const { createCollection, setCollectionVisibility } =
  await import("@/features/library/organize-actions");

type User = Awaited<ReturnType<typeof signedInUser>> & { username: string };

/** A word nobody else's content contains. */
const WORD = `zq${randomUUID().replace(/-/g, "").slice(0, 8)}`;
const GENRE = `Noir ${WORD}`;
const TOPIC = `noir-${WORD}`;
const LONELY = `Lonely ${WORD}`;
const NOTE = `secret-note-${randomUUID()}`;
const TAG = `secret-tag-${randomUUID().slice(0, 8)}`;
const COLLECTION = `secret-collection-${randomUUID().slice(0, 8)}`;
const HIDDEN = `secret-unpublished-${randomUUID().slice(0, 8)}`;

let ava: User;
let ben: User;
/** Likes books. */
let cleo: User;
/** No interests. */
let dan: User;
let newcomer: Awaited<ReturnType<typeof signedInUser>>;
const byType = new Map<ItemType, string>();
let avaBook: string;
let benBook: string;
let benFilm: string;
let hidden: string;

const as = (user: { id: string; client: unknown } | null) => {
  session.user = user;
};

async function onboard(label: string, name: string, interests: string[]): Promise<User> {
  const user = await signedInUser(label);
  const username = uniqueUsername(label.replace(/-/g, "_"));
  const { error } = await user.client
    .from("profiles")
    .update({
      username,
      display_name: name,
      interests,
      onboarded_at: new Date().toISOString(),
    })
    .eq("id", user.id);
  if (error) throw error;
  return { ...user, username };
}

async function publish(user: User, values: Record<string, unknown>) {
  const { data, error } = await user.client
    .from("publications")
    .insert({ type: "book", title: "Untitled", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function like(user: User, id: string, at?: Date) {
  as(user);
  const result = await setLiked(id, true);
  if (!result.ok) throw new Error(result.error);
  if (at) {
    const { error } = await adminClient()
      .from("recommendation_likes")
      .update({ created_at: at.toISOString() })
      .eq("publication_id", id)
      .eq("user_id", user.id);
    if (error) throw error;
  }
}

const ids = (page: { recommendations: { id: string }[] }) =>
  page.recommendations.map((rec) => rec.id);
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

async function publishGuide(user: User, title: string, entries: string[], live = true) {
  as(user);
  const created = await createCollection({
    name: title,
    description: `About ${WORD}`,
    kind: "manual",
    visibility: live ? "public" : "private",
  });
  if (!created.ok) throw new Error(created.error);
  const saved = await guides.saveGuide(created.id, {
    revision: 1,
    title,
    description: `About ${WORD}`,
    sections: [],
    entries: entries.map((publicationId) => ({
      id: randomUUID(),
      publicationId,
      sectionId: null,
      note: null,
    })),
  });
  if (!saved.ok) throw new Error(saved.error);
  return created.id;
}

beforeAll(async () => {
  [ava, ben, cleo, dan, newcomer] = await Promise.all([
    onboard("dv-ava", `Ava Müller ${WORD}`, ["books", "design"]),
    onboard("dv-ben", "Ben Discovery", ["movies"]),
    onboard("dv-cleo", "Cleo Discovery", ["books"]),
    onboard("dv-dan", "Dan Discovery", []),
    signedInUser("dv-new"),
  ]);

  // A private save with a note, a tag and a collection, then published.
  const { data: item, error } = await ava.client
    .from("items")
    .insert({ type: "book", title: `Private title ${WORD}`, notes: NOTE })
    .select("id")
    .single();
  if (error) throw error;
  const { data: tag } = await ava.client.from("tags").insert({ name: TAG }).select("id").single();
  const { data: folder } = await ava.client
    .from("collections")
    .insert({ name: COLLECTION, visibility: "private" })
    .select("id")
    .single();
  const links = await Promise.all([
    ava.client.from("item_tags").insert({ item_id: item.id, tag_id: tag!.id }),
    ava.client.from("collection_items").insert({ item_id: item.id, collection_id: folder!.id }),
  ]);
  for (const link of links) if (link.error) throw link.error;

  for (const type of ITEM_TYPES) {
    byType.set(type, await publish(ava, { type, title: `Every type ${type}`, caption: WORD }));
  }
  avaBook = await publish(ava, {
    item_id: item.id,
    title: "The Quiet Café",
    details: { author: "Zoë Quill", genre: `${GENRE}, ${LONELY}` },
  });
  benBook = await publish(ben, {
    title: "Harbour Lights",
    description: "A lighthouse keeper's year.",
    details: { genre: GENRE },
  });
  benFilm = await publish(ben, {
    type: "movie",
    title: "Night Ferry",
    details: { genre: GENRE },
  });
  hidden = await publish(ben, { title: HIDDEN, caption: WORD, details: { genre: GENRE } });
  const { error: hideError } = await ben.client
    .from("publications")
    .update({ status: "unpublished" })
    .eq("id", hidden);
  if (hideError) throw hideError;
});

afterAll(async () => {
  await Promise.all(
    [ava, ben, cleo, dan, newcomer].filter(Boolean).map((user) => deleteUser(user.id)),
  );
});

describe("everyone's recommendations", () => {
  it("shows every type to anyone, newest first", async () => {
    as(null);
    const page = await discovery.listDiscovery("recent", { query: "every type" });
    const mine = page.recommendations.filter((rec) => rec.caption === WORD);
    expect(mine.map((rec) => rec.type)).toEqual([...ITEM_TYPES].reverse());
    expect(mine[0].author.username).toBe(ava.username);
    expect(page.likedIds).toEqual([]);
  });

  it("filters by several types at once", async () => {
    const page = await discovery.listDiscovery("recent", {
      query: WORD,
      types: ["recipe", "place"],
    });
    expect(new Set(page.recommendations.map((rec) => rec.type))).toEqual(
      new Set(["recipe", "place"]),
    );
  });

  it("pages without missing or adding anything, even when something is published in between", async () => {
    as(null);
    const filters = { ...NO_FILTERS, query: WORD };
    const total = discovery.countMatching(await discovery.getFacets(filters), []);
    // All of Ava's (found by her name) and nothing of Ben's by name.
    expect(total).toBe(ITEM_TYPES.length + 3);

    const first = await discovery.listDiscovery("recent", filters, { limit: 8 });
    // The app and database clocks may differ slightly; page as of the database's.
    const { data: clock } = await adminClient()
      .from("publications")
      .select("published_at")
      .eq("id", benFilm)
      .single();
    const asOf = clock!.published_at!;
    const late = await publish(ava, { title: `Late ${WORD}` });
    const seen = ids(first);
    let offset = first.nextOffset;
    for (let hasMore = first.hasMore; hasMore;) {
      const next = await actions.loadDiscovery("recent", filters, { offset, asOf });
      if (!next.ok) throw new Error(next.error);
      // Pages overlap a little on purpose; readers leave out what they have.
      seen.push(...ids(next).filter((id) => !seen.includes(id)));
      offset = next.nextOffset;
      hasMore = next.hasMore;
    }
    expect(seen).toHaveLength(total);
    expect(seen).not.toContain(late);
    await ava.client.from("publications").delete().eq("id", late);
  });

  it("reports real like and comment counts, and the viewer's own likes", async () => {
    await like(cleo, benBook);
    await like(dan, benBook);
    const { error } = await cleo.client
      .from("recommendation_comments")
      .insert({ publication_id: benBook, body: "Lovely." });
    expect(error).toBeNull();
    as(dan);
    const page = await discovery.listDiscovery("popular", { topics: [TOPIC] });
    expect(page.recommendations[0]).toMatchObject({ id: benBook, likes: 2, comments: 1 });
    expect(page.likedIds).toEqual([benBook]);
    // Ties fall back to the newest.
    expect(ids(page).slice(1)).toEqual([benFilm, avaBook]);
  });

  it("trends on recent activity by other people", async () => {
    // Two old likes on the film; Ava's own like on her book.
    await like(cleo, benFilm, daysAgo(25));
    await like(dan, benFilm, daysAgo(25));
    await like(ava, avaBook);
    as(null);
    expect(ids(await discovery.listDiscovery("trending", { topics: [TOPIC] }))).toEqual([
      benBook,
      benFilm,
    ]);
    // A month and more ago no longer counts, though it stays popular.
    await like(cleo, benFilm, daysAgo(40));
    await like(dan, benFilm, daysAgo(40));
    expect(ids(await discovery.listDiscovery("trending", { topics: [TOPIC] }))).toEqual([benBook]);
    expect(ids(await discovery.listDiscovery("popular", { topics: [TOPIC] }))).toContain(benFilm);
  });

  it("drops a recommendation everywhere as soon as it's unpublished", async () => {
    as(null);
    const gone = await publish(ben, { title: `Going ${WORD}`, details: { genre: GENRE } });
    const everywhere = async () =>
      (
        await Promise.all([
          discovery.listDiscovery("recent", { query: `going ${WORD}` }),
          discovery.listDiscovery("popular", { topics: [TOPIC] }),
          discovery.listDiscovery("for_you", { topics: [TOPIC] }),
        ])
      ).map((page) => ids(page).includes(gone));
    expect(await everywhere()).toEqual([true, true, true]);
    await ben.client.from("publications").update({ status: "unpublished" }).eq("id", gone);
    expect(await everywhere()).toEqual([false, false, false]);
    await ben.client.from("publications").delete().eq("id", gone);
  });
});

describe("for you", () => {
  it("puts matching interests first, and leaves out what's already liked or theirs", async () => {
    // Cleo likes books and has already liked Ben's.
    as(cleo);
    const mine = ids(await discovery.listDiscovery("for_you", { topics: [TOPIC] }));
    expect(mine[0]).toBe(avaBook);
    expect(mine).not.toContain(benBook);
    as(ava);
    const hers = ids(await discovery.listDiscovery("for_you", { topics: [TOPIC] }));
    expect(hers).not.toContain(avaBook);
    expect(hers).toContain(benBook);
  });

  it("still works without interests, or an account", async () => {
    for (const viewer of [dan, null]) {
      as(viewer);
      const page = await discovery.listDiscovery("for_you", { query: WORD }, { limit: 12 });
      expect(page.recommendations).toHaveLength(12);
      // A mix, not one kind of thing.
      expect(new Set(page.recommendations.map((rec) => rec.type)).size).toBeGreaterThan(5);
    }
  });

  it("favours people the viewer follows, without leaving out the rest", async () => {
    const [one, two] = [
      await publish(ava, { type: "note", title: `Follow ${WORD}a`, description: "x" }),
      await publish(ben, { type: "note", title: `Follow ${WORD}b`, description: "x" }),
    ];
    const order = async () =>
      ids(await discovery.listDiscovery("for_you", { query: `follow ${WORD}` }));
    as(dan);
    expect(await order()).toEqual([two, one]);
    expect(await setFollowing(ava.id, true)).toMatchObject({ ok: true, following: true });
    expect(await order()).toEqual([one, two]);
    expect(await setFollowing(ava.id, false)).toMatchObject({ ok: true, following: false });
    expect(await order()).toEqual([two, one]);
    await Promise.all([
      ava.client.from("publications").delete().eq("id", one),
      ben.client.from("publications").delete().eq("id", two),
    ]);
  });
});

describe("topics and categories", () => {
  it("lists a topic once two people share it, with its real count", async () => {
    as(null);
    const facets = await discovery.getFacets({ topics: [TOPIC] }, { topics: 60 });
    expect(facets.topics.find((topic) => topic.key === TOPIC)).toMatchObject({
      label: GENRE,
      kind: "genre",
      total: 3,
    });
    expect(facets.types).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "book", total: 2 }),
        expect.objectContaining({ type: "movie", total: 1 }),
      ]),
    );
    expect(facets.interests.find((interest) => interest.id === "books")?.total).toBe(2);

    // Shared by Ava alone: usable, but not suggested to everyone.
    const all = await discovery.getFacets({ query: WORD }, { topics: 60 });
    expect(all.topics.map((topic) => topic.key)).not.toContain(`lonely-${WORD}`);
  });

  it("combines filters, and removing one brings the rest back", async () => {
    const read = async (filters: Parameters<typeof discovery.listDiscovery>[1]) =>
      ids(await discovery.listDiscovery("recent", filters)).sort();
    const both = await read({ topics: [TOPIC] });
    expect(both).toEqual([avaBook, benBook, benFilm].sort());
    expect(await read({ topics: [TOPIC], types: ["movie"] })).toEqual([benFilm]);
    expect(await read({ topics: [TOPIC], interest: "books" })).toEqual([avaBook, benBook].sort());
    expect(await read({ topics: [TOPIC], types: ["game"] })).toEqual([]);
    expect(await read({ topics: [TOPIC], types: [] })).toEqual(both);
    expect(await read({ topics: [`nothing-${WORD}`] })).toEqual([]);
  });

  it("only knows topics from approved details", async () => {
    const { data } = await adminClient()
      .from("publications")
      .select("topics, interests")
      .eq("id", avaBook)
      .single();
    expect(data?.topics.sort()).toEqual([`lonely-${WORD}`, TOPIC].sort());
    expect(data?.interests).toEqual(["books"]);
  });
});

describe("search", () => {
  const search = async (query: string) =>
    ids(await discovery.listDiscovery("relevance", { query }));

  it("finds recommendations by title, description, details and creator", async () => {
    as(null);
    expect(await search(`quiet cafe ${WORD}`)).toEqual([avaBook]); // accents don't matter
    expect(await search("lighthouse keeper's")).toContain(benBook);
    expect(await search("zoe quill")).toContain(avaBook);
    expect(await search(`@${ben.username}`)).toEqual(expect.arrayContaining([benBook, benFilm]));
    expect(await search(`muller ${WORD}`)).toContain(avaBook);
  });

  it("puts the closest title first", async () => {
    const exact = await publish(ava, { title: WORD });
    expect((await search(WORD))[0]).toBe(exact);
    await ava.client.from("publications").delete().eq("id", exact);
  });

  it("treats wildcards as text", async () => {
    expect(await search(`%${WORD}%`)).toEqual([]);
    expect(await search("___________")).toEqual([]);
  });

  it("can't find anything private", async () => {
    for (const viewer of [null, cleo, ava, ben]) {
      as(viewer);
      for (const secret of [NOTE, TAG, COLLECTION, HIDDEN, "Private title"]) {
        const query = secret === "Private title" ? `private title ${WORD}` : secret;
        expect(await search(query), secret).toEqual([]);
        expect((await discovery.listDiscoveryCollections("recent", { query })).guides).toEqual([]);
        expect((await discoverPeople({ query })).people).toEqual([]);
      }
    }
  });

  it("refuses filters that aren't valid", async () => {
    const position = { offset: 0, asOf: new Date().toISOString() };
    for (const [filters, at] of [
      [{ ...NO_FILTERS, types: ["secret"] }, position],
      [{ ...NO_FILTERS, topics: ["a'b"] }, position],
      [{ ...NO_FILTERS, interest: "spying" }, position],
      [NO_FILTERS, { ...position, offset: -1 }],
      [NO_FILTERS, { ...position, asOf: "yesterday" }],
    ] as const) {
      const result = await actions.loadDiscovery("recent", filters as never, at);
      expect(result).toEqual({ ok: false, error: "Those filters aren't valid." });
    }
  });
});

describe("collections", () => {
  let live: string;
  let hiddenOne: string;

  beforeAll(async () => {
    live = await publishGuide(ben, "Harbour reading", [avaBook, benBook]);
    hiddenOne = await publishGuide(ben, `Private ${WORD}`, [avaBook], false);
    await publishGuide(ben, `Empty ${WORD}`, []);
  });

  const found = async (
    filters: Parameters<typeof discovery.listDiscoveryCollections>[1],
    sort: "recent" | "popular" | "relevance" = "recent",
  ) => (await discovery.listDiscoveryCollections(sort, filters)).guides.map((guide) => guide.id);

  it("finds public ones by title, description and creator, never private or empty ones", async () => {
    as(null);
    expect(await found({ query: WORD })).toEqual([live]);
    expect(await found({ query: "harbour reading" }, "relevance")).toContain(live);
    expect(await found({ query: ben.username })).toEqual([live]);
    expect(await found({ query: `Private ${WORD}` })).not.toContain(hiddenOne);
    expect(await found({ query: `Empty ${WORD}` })).toEqual([]);
    as(cleo);
    expect(await found({ query: `Private ${WORD}` })).not.toContain(hiddenOne);
  });

  it("browses by what's inside", async () => {
    expect(await found({ topics: [TOPIC] })).toEqual([live]);
    expect(await found({ topics: [TOPIC], types: ["book"], interest: "books" })).toEqual([live]);
    expect(await found({ topics: [TOPIC], types: ["game"] })).toEqual([]);
  });

  it("ranks by real likes, and links to the guide with its count", async () => {
    const page = await discovery.listDiscoveryCollections("popular", { query: WORD });
    expect(page.guides[0]).toMatchObject({
      title: "Harbour reading",
      count: 2,
      author: { username: ben.username },
    });
    expect(page.guides[0].slug).toMatch(/^harbour-reading/);
    expect(page.guides[0].likes).toBe(3); // two on Ben's book, one on Ava's
  });

  it("disappear from Explore, search and beside posts when they're made private", async () => {
    const beside = async () =>
      (await discovery.getRelated(avaBook)).collections.map((guide) => guide.id);
    for (const viewer of [null, cleo]) {
      as(viewer);
      expect(await beside()).toContain(live);
    }
    as(ben);
    expect(await setCollectionVisibility(live, "private")).toEqual({ ok: true });
    for (const viewer of [null, cleo]) {
      as(viewer);
      expect(await found({ query: WORD })).toEqual([]);
      expect(await found({ topics: [TOPIC] })).toEqual([]);
      expect(await found({ query: ben.username })).toEqual([]);
      expect(await beside()).not.toContain(live);
    }
    as(ben);
    expect(await setCollectionVisibility(live, "public")).toEqual({ ok: true });
    as(null);
    expect(await found({ query: WORD })).toEqual([live]);
  });
});

describe("the front page", () => {
  it("shows nothing twice, and never the viewer's own", async () => {
    for (const viewer of [ava, dan, null]) {
      as(viewer);
      const front = await discovery.getExploreFront(!viewer);
      const all = Object.values(front.sections).flat();
      expect(all.length).toBeGreaterThan(0);
      expect(new Set(all.map((rec) => rec.id)).size).toBe(all.length);
      if (viewer) expect(all.map((rec) => rec.author.username)).not.toContain(viewer.username);
      expect(front.isEmpty).toBe(false);
      for (const rec of front.sections.popular) expect(rec.likes).toBeGreaterThan(0);
      if (!viewer) continue;
      // What suits them is in Community; what's new stands in while nothing stands out.
      const { for_you, trending, popular, recent } = front.sections;
      expect(for_you).toEqual([]);
      expect(recent.length > 0).toBe(!trending.length && !popular.length);
    }
  });
});

describe("people", () => {
  it("can be found by name, username or interest, by anyone", async () => {
    as(null);
    const names = async (query: string) =>
      (await discoverPeople({ query })).people.map((person) => person.username);
    expect(await names(`ava muller ${WORD}`)).toEqual([ava.username]);
    expect((await names(`@${ben.username}`))[0]).toBe(ben.username);
    expect(await names("design")).toContain(ava.username);
    const more = await loadPeople({ query: ben.username, sort: "suggested" }, 0);
    expect(more.ok && more.people[0]).toMatchObject({
      username: ben.username,
      recommendations: 2,
      isFollowing: false,
    });
  });

  it("are never the viewer, followed already (as suggestions) or unfinished", async () => {
    as(cleo);
    await setFollowing(ava.id, true);
    const suggested = (await discoverPeople({ limit: 48 })).people.map((person) => person.id);
    for (const id of [cleo.id, ava.id, newcomer.id]) expect(suggested).not.toContain(id);
    const [found] = (await discoverPeople({ query: ava.username })).people;
    expect(found).toMatchObject({ id: ava.id, isFollowing: true, followers: 1 });
    await setFollowing(ava.id, false);
  });

  it("needs an account to follow", async () => {
    as(null);
    expect(await setFollowing(ava.id, true)).toMatchObject({ ok: false, signIn: true });
  });
});

describe("related recommendations", () => {
  it("offers similar ones by others, more by the author, and collections", async () => {
    as(null);
    const related = await discovery.getRelated(avaBook);
    expect(related.similar.slice(0, 2).map((rec) => rec.id)).toEqual([benBook, benFilm]);
    expect(related.fromAuthor).toHaveLength(4);
    expect(related.fromAuthor.every((rec) => rec.author.username === ava.username)).toBe(true);
    expect(related.collections.map((guide) => guide.title)).toContain("Harbour reading");
    const all = [...related.similar, ...related.fromAuthor].map((rec) => rec.id);
    expect(new Set(all).size).toBe(all.length);
    expect(all).not.toContain(avaBook);
    expect(all).not.toContain(hidden);
  });

  it("has nothing for a recommendation that isn't public", async () => {
    as(ben);
    const related = await discovery.getRelated(hidden);
    expect(related).toEqual({ similar: [], fromAuthor: [], collections: [], likedIds: [] });
  });
});

describe("privacy", () => {
  it("never returns private data to anyone", async () => {
    for (const viewer of [null, cleo]) {
      as(viewer);
      const client = viewer?.client ?? anonClient();
      const reads = await Promise.all([
        client.rpc("discover_recommendations", { p_query: WORD, p_limit: 60 }),
        client.rpc("explore_sections", { p_limit: 60 }),
        client.rpc("discover_facets", { p_query: WORD, p_topic_limit: 60, p_covers: true }),
        client.rpc("discover_guides", { p_query: WORD, p_limit: 60 }),
        client.rpc("related_to_recommendation", { p_id: avaBook }),
        client.rpc("discover_profiles", { p_query: WORD, p_limit: 60 }),
      ]);
      for (const read of reads) expect(read.error).toBeNull();
      const text = JSON.stringify(reads.map((read) => read.data));
      for (const secret of [NOTE, TAG, COLLECTION, HIDDEN, "Private title", "storage_path"]) {
        expect(text).not.toContain(secret);
      }
      for (const user of [ava, ben, cleo, dan]) expect(text).not.toContain(user.email);
      const columns = Object.keys(reads[0].data![0]);
      for (const column of ["user_id", "item_id", "search_text", "status"]) {
        expect(columns).not.toContain(column);
      }
    }
  });

  it("keeps the tables and building blocks closed", async () => {
    const anon = anonClient();
    const table = await anon.from("publications").select("search_text").limit(1);
    expect(table.error?.code).toBe("42501");
    // Someone else's rows stay invisible to signed-in people too.
    const others = await cleo.client.from("publications").select("search_text").eq("id", hidden);
    expect(others.data).toEqual([]);
    for (const client of [anon, cleo.client]) {
      const { error } = await client.rpc("rank_recommendations", {
        p_sort: "recent",
        p_query: "",
        p_types: [],
        p_topics: [],
        p_interest: "",
        p_as_of: new Date().toISOString(),
        p_limit: 5,
        p_offset: 0,
      });
      expect(error?.code).toBe("42501");
    }
  });
});
