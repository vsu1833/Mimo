import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { anonClient, deleteUser, makePng, signedInUser, uniqueUsername } from "./helpers";

/**
 * Public and private collections against the local database as real users. The
 * app's own actions and reads run here too (only the request context is
 * stubbed), so Row Level Security, grants, constraints, `save_guide` and the
 * code that calls them are tested together. What becomes of private saves in a
 * public collection is in shared-collections.test.ts.
 */

const session = vi.hoisted(() => ({
  user: null as { id: string; client: unknown } | null,
}));

vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {} }));
// What's done once the answer is sent (tidying up) is tested in shared-collections.test.ts.
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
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
  getViewer: async () => null,
}));

const actions = await import("@/features/guides/actions");
const data = await import("@/features/guides/data");
const { draftFrom, toSaveInput, addEntry, addSection, updateSection, setEntryNote } =
  await import("@/features/guides/draft");
const { getCollection, listCollections } = await import("@/features/library/data");
const {
  createCollection,
  deleteCollection,
  newCoverPath,
  setCollectionVisibility,
  updateCollection,
} = await import("@/features/library/organize-actions");

type User = Awaited<ReturnType<typeof signedInUser>> & { username: string };
let alice: User;
let bob: User;
let newcomer: Awaited<ReturnType<typeof signedInUser>>;
/** Alice's, with one private save and one she has shared as `a1`. */
let secretCollection: string;
let privateItem: string;
let sharedItem: string;
/** Published: two of Alice's, two of Bob's. */
let a1: string;
let a2: string;
let b1: string;
let b2: string;
/** Alice's, never published. */
let hidden: string;

const NOTE = "secret-note-guides-7c1e: ask for the back room";
const COLLECTION_NAME = "secret-collection-guides-7c1e";
const TAG = "secret-tag-guides-7c1e";
const PRIVATE_TITLE = "secret-item-guides-7c1e";
const HIDDEN_TITLE = "secret-unpublished-guides-7c1e";

const as = (user: { id: string; client: unknown } | null) => {
  session.user = user;
};

async function onboard(label: string, name: string): Promise<User> {
  const user = await signedInUser(label);
  const username = uniqueUsername(label.replace(/-/g, "_"));
  const { error } = await user.client
    .from("profiles")
    .update({ username, display_name: name, onboarded_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) throw error;
  return { ...user, username };
}

async function publish(user: User, values: Record<string, unknown> = {}) {
  const { data: row, error } = await user.client
    .from("publications")
    .insert({ type: "place", title: "Café Lumen", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return row.id;
}

const setStatus = async (user: User, id: string, status: string) => {
  const { error } = await user.client.from("publications").update({ status }).eq("id", id);
  if (error) throw error;
};

/** Makes a collection others see these posts in, or would, through the app's own actions. */
async function makeGuide(
  user: User,
  ids: string[],
  options: { title?: string; public?: boolean } = {},
) {
  as(user);
  const created = await createCollection({
    name: options.title ?? "Best cafés",
    description: "",
    kind: "manual",
    visibility: "private",
  });
  if (!created.ok) throw new Error(created.error);
  const saved = await actions.saveGuide(created.id, {
    revision: 1,
    title: options.title ?? "Best cafés",
    description: "Where I actually go.",
    sections: [],
    entries: ids.map((id) => ({
      id: randomUUID(),
      publicationId: id,
      sectionId: null,
      note: null,
    })),
  });
  if (!saved.ok) throw new Error(saved.error);
  if (options.public) {
    const open = await setCollectionVisibility(created.id, "public");
    if (!open.ok) throw new Error(open.error);
  }
  return saved.guide;
}

/** Everything a visitor or another member can ask about a collection, however they ask. */
async function answersTo(client: User["client"], id: string, slug: string) {
  const answers = await Promise.all([
    client.from("public_guides").select("*").eq("id", id),
    client.from("public_guides").select("*").eq("slug", slug),
    client.from("public_guide_sections").select("*").eq("guide_id", id),
    client.from("public_guide_entries").select("*").eq("guide_id", id),
    client.rpc("guide_cover_file", { p_guide_id: id }),
    client.rpc("discover_guides", { p_limit: 60 }).eq("id", id),
  ]);
  for (const { error } of answers) if (error) throw error;
  return answers.flatMap(({ data: rows }) => (rows ?? []) as Record<string, unknown>[]);
}

const entryIds = async (slug: string) =>
  (await data.getPublicGuide(slug))?.entries.map((entry) => entry.recommendation.id) ?? null;

beforeAll(async () => {
  [alice, bob, newcomer] = await Promise.all([
    onboard("gd-alice", "Alice Guides"),
    onboard("gd-bob", "Bob Guides"),
    signedInUser("gd-new"),
  ]);
  const insertItem = async (values: { type: string; title: string; notes?: string }) => {
    const { data: row, error } = await alice.client
      .from("items")
      .insert(values)
      .select("id")
      .single();
    if (error) throw error;
    return row.id;
  };
  privateItem = await insertItem({ type: "place", title: PRIVATE_TITLE, notes: NOTE });
  sharedItem = await insertItem({ type: "place", title: "Café Lumen, saved", notes: NOTE });

  const { data: tag } = await alice.client.from("tags").insert({ name: TAG }).select("id").single();
  await alice.client.from("item_tags").insert({ item_id: sharedItem, tag_id: tag!.id });

  const { data: collection, error } = await alice.client
    .from("collections")
    .insert({ name: COLLECTION_NAME, description: "Only for me", visibility: "private" })
    .select("id")
    .single();
  if (error) throw error;
  secretCollection = collection.id;
  const { error: linkError } = await alice.client.from("collection_items").insert([
    { collection_id: secretCollection, item_id: privateItem },
    { collection_id: secretCollection, item_id: sharedItem },
  ]);
  if (linkError) throw linkError;

  a1 = await publish(alice, { item_id: sharedItem, caption: "Go early." });
  a2 = await publish(alice, { title: "Tide Bakery" });
  hidden = await publish(alice, { title: HIDDEN_TITLE, status: "unpublished" });
  b1 = await publish(bob, { title: "Bob's Diner" });
  b2 = await publish(bob, { title: "Bob's Bistro" });
});

afterAll(async () => {
  as(null);
  await Promise.all([alice, bob, newcomer].filter(Boolean).map((user) => deleteUser(user.id)));
});

describe("a new collection", () => {
  it("is everyone's to see unless its owner chooses otherwise", async () => {
    const { data: made, error } = await alice.client
      .from("collections")
      .insert({ name: "Best Cafés in Goa!", description: "Where I go." })
      .select("id, slug, visibility")
      .single();
    if (error) throw error;
    expect(made.visibility).toBe("public");
    expect(made.slug).toMatch(/^best-cafes-in-goa-[0-9a-f]{8}$/);
    for (const viewer of [null, bob]) {
      as(viewer);
      expect(await data.getPublicGuide(made.slug)).toMatchObject({
        title: "Best Cafés in Goa!",
        description: "Where I go.",
        author: { username: alice.username },
        entries: [],
      });
      // On her profile by itself, though there's nothing in it for Explore yet.
      const { guides } = await data.listPublicGuides({ username: alice.username });
      expect(guides.map(({ id }) => id)).toContain(made.id);
      const everyone = await data.listPublicGuides({ limit: 48 });
      expect(everyone.guides.map(({ id }) => id)).not.toContain(made.id);
    }
    as(alice);
    expect(await getCollection(made.id)).toMatchObject({ visibility: "public", slug: made.slug });
    await deleteCollection(made.id);
  });

  it("is nobody else's when it's private", async () => {
    const guide = await makeGuide(alice, [a1], { title: "Only mine" });
    expect(guide).toMatchObject({ visibility: "private", publishedAt: null, count: 1 });
    for (const viewer of [null, bob]) {
      as(viewer);
      expect(await data.getPublicGuide(guide.slug)).toBeNull();
      expect(await data.getOwnGuide(guide.id)).toBeNull();
      const { guides } = await data.listPublicGuides({ username: alice.username });
      expect(guides.map(({ id }) => id)).not.toContain(guide.id);
      expect(
        await answersTo((viewer?.client ?? anonClient()) as never, guide.id, guide.slug),
      ).toEqual([]);
    }
    const table = await bob.client.from("collections").select("id").eq("id", guide.id);
    expect(table.data).toEqual([]);
    as(alice);
    expect((await listCollections()).map(({ id }) => id)).toContain(guide.id);
  });

  it("can't be given an address, date, version or owner, or a third setting", async () => {
    const attempts: [Record<string, unknown>, string][] = [
      [{ slug: "mine" }, "42501"],
      [{ published_at: new Date().toISOString() }, "42501"],
      [{ revision: 9 }, "42501"],
      [{ user_id: bob.id }, "42501"],
      [{ visibility: "friends" }, "23514"],
    ];
    for (const [values, code] of attempts) {
      const { error } = await alice.client.from("collections").insert({ name: "x", ...values });
      expect(error?.code, JSON.stringify(values)).toBe(code);
    }
  });

  it("shows nobody anything of a person who hasn't finished their profile", async () => {
    const { data: made, error } = await newcomer.client
      .from("collections")
      .insert({ name: "Hi" })
      .select("id, slug")
      .single();
    if (error) throw error;
    expect(await answersTo(anonClient() as never, made.id, made.slug)).toEqual([]);
    expect(await answersTo(bob.client, made.id, made.slug)).toEqual([]);
  });
});

describe("the one switch", () => {
  it("opens a collection to anyone, closes it at once, and keeps everything", async () => {
    const guide = await makeGuide(alice, [a1, b1], { public: true });
    const shown = await data.getPublicGuide(guide.slug);
    expect(shown).toMatchObject({
      title: "Best cafés",
      count: 2,
      author: { username: alice.username, displayName: "Alice Guides" },
    });
    // The recommendation's author, not the collection's.
    expect(shown?.entries[1].recommendation.author.username).toBe(bob.username);
    const firstPublished = shown?.publishedAt;
    expect(firstPublished).toBeTruthy();
    const clients = [anonClient(), bob.client] as User["client"][];
    for (const client of clients) {
      expect((await answersTo(client, guide.id, guide.slug)).length).toBeGreaterThan(3);
    }

    as(alice);
    expect(await setCollectionVisibility(guide.id, "private")).toEqual({ ok: true });
    for (const viewer of [null, bob]) {
      as(viewer);
      expect(await data.getPublicGuide(guide.slug)).toBeNull();
      const { guides } = await data.listPublicGuides({ username: alice.username });
      expect(guides.map(({ id }) => id)).not.toContain(guide.id);
    }
    for (const client of clients) {
      expect(await answersTo(client, guide.id, guide.slug)).toEqual([]);
    }

    // All of it is still there for her, and it comes back at the same address.
    as(alice);
    expect((await data.getOwnGuide(guide.id))?.entries).toHaveLength(2);
    expect(await getCollection(guide.id)).toMatchObject({
      name: "Best cafés",
      visibility: "private",
      itemCount: 2,
    });
    expect(await setCollectionVisibility(guide.id, "public")).toEqual({ ok: true });
    as(null);
    const again = await data.getPublicGuide(guide.slug);
    expect(again?.entries.map((entry) => entry.id)).toEqual(shown?.entries.map(({ id }) => id));
    expect(again?.publishedAt).toBe(firstPublished);
  });

  it("is in the editor too, with the name and description", async () => {
    const guide = await makeGuide(alice, [a1], { title: "Edited" });
    const details = { name: "Edited", description: "Come in." };
    expect(await updateCollection(guide.id, { ...details, visibility: "public" })).toEqual({
      ok: true,
    });
    as(null);
    expect(await data.getPublicGuide(guide.slug)).toMatchObject({ description: "Come in." });
    as(alice);
    await updateCollection(guide.id, { ...details, visibility: "private" });
    as(null);
    expect(await data.getPublicGuide(guide.slug)).toBeNull();
    as(alice);
    const wrong = { ...details, visibility: "friends" as never };
    expect((await updateCollection(guide.id, wrong)).ok).toBe(false);
    expect((await setCollectionVisibility(guide.id, "friends" as never)).ok).toBe(false);
  });

  it("can't be used by anyone but the owner", async () => {
    const open = await makeGuide(alice, [a1], { public: true });
    const closed = await makeGuide(alice, [a1]);
    as(bob);
    expect((await setCollectionVisibility(open.id, "private")).ok).toBe(false);
    expect((await setCollectionVisibility(closed.id, "public")).ok).toBe(false);
    for (const id of [open.id, closed.id]) {
      const { data: rows } = await bob.client
        .from("collections")
        .update({ visibility: "public", name: "Bob's now" })
        .eq("id", id)
        .select("id");
      expect(rows).toEqual([]);
      const nobody = await anonClient()
        .from("collections")
        .update({ visibility: "public" })
        .eq("id", id);
      expect(nobody.error?.code).toBe("42501");
    }
    as(null);
    await expect(setCollectionVisibility(closed.id, "public")).rejects.toThrow("redirect:/login");
    expect(await data.getPublicGuide(open.slug)).toMatchObject({ title: "Best cafés" });
    expect(await data.getPublicGuide(closed.slug)).toBeNull();
  });

  it("keeps its address for good once it was public", async () => {
    const guide = await makeGuide(alice, [a1], { title: "First name" });
    as(alice);
    const input = toSaveInput(draftFrom(guide), guide.revision);
    const renamed = await actions.saveGuide(guide.id, { ...input, title: "Second name" });
    if (!renamed.ok) throw new Error(renamed.error);
    expect(renamed.guide.slug).toMatch(/^second-name-/);
    await setCollectionVisibility(guide.id, "public");
    const later = await actions.saveGuide(guide.id, {
      ...input,
      revision: renamed.guide.revision,
      title: "Third name",
    });
    if (!later.ok) throw new Error(later.error);
    expect(later.guide.slug).toBe(renamed.guide.slug);
    expect(later.guide.title).toBe("Third name");
    // Also while it's private in between.
    await setCollectionVisibility(guide.id, "private");
    const details = { name: "Fourth name", description: "", visibility: "private" as const };
    await updateCollection(guide.id, details);
    await setCollectionVisibility(guide.id, "public");
    as(null);
    expect(await data.getPublicGuide(renamed.guide.slug)).toMatchObject({ title: "Fourth name" });
  });

  it("closes it to somebody who's blocked, whatever it's set to", async () => {
    const guide = await makeGuide(alice, [a1], { public: true });
    const block = (blocked: boolean) =>
      alice.client
        .rpc("set_user_blocked", { p_username: bob.username, p_blocked: blocked })
        .throwOnError();
    await block(true);
    try {
      as(bob);
      expect(await data.getPublicGuide(guide.slug)).toBeNull();
      expect((await data.listPublicGuides({ username: alice.username })).guides).toEqual([]);
      expect(await answersTo(bob.client, guide.id, guide.slug)).toEqual([]);
    } finally {
      await block(false);
    }
    expect(await data.getPublicGuide(guide.slug)).not.toBeNull();
  });
});

describe("what's in it", () => {
  it("shows posts by itself, and nothing else of its owner's", async () => {
    as(alice);
    // Renamed as it's made public: the name it had in private isn't in its address either.
    // What's private in it doesn't show, and she'll be asked about that.
    expect(
      await updateCollection(secretCollection, {
        name: "Quiet cafés",
        description: "For reading.",
        visibility: "public",
      }),
    ).toEqual({ ok: true, decide: true });
    const before = (await data.getOwnGuide(secretCollection))!;
    expect(before.slug).toMatch(/^quiet-cafes-[0-9a-f]{8}$/);
    expect(before.entries.map((entry) => entry.publicationId)).toEqual([a1]);
    const { data: publications } = await alice.client
      .from("publications")
      .select("id")
      .eq("item_id", privateItem);
    expect(publications).toEqual([]);

    const { saves } = await data.listGuideSource(secretCollection);
    expect(new Map(saves.map((save) => [save.itemId, save.recommendation?.id ?? null]))).toEqual(
      new Map([
        [privateItem, null],
        [sharedItem, a1],
      ]),
    );
    const saved = await actions.saveGuide(secretCollection, {
      revision: before.revision,
      title: "Quiet cafés",
      description: "For reading.",
      sections: [],
      entries: before.entries.map(({ id, publicationId }) => ({
        ...{ id, publicationId },
        sectionId: null,
        note: "My usual.",
      })),
    });
    expect(saved.ok).toBe(true);
    const other = await makeGuide(alice, [a1], { title: `Private, ${COLLECTION_NAME}` });

    // Nothing private in anything a visitor or another member can read.
    for (const viewer of [null, bob]) {
      as(viewer);
      const client = (viewer?.client ?? anonClient()) as User["client"];
      const shown = await data.getPublicGuide(before.slug);
      expect(shown).toMatchObject({ title: "Quiet cafés", count: 1 });
      const visible = JSON.stringify([
        shown,
        await data.listPublicGuides({ username: alice.username }),
        await data.countPublicGuides(alice.username),
        await answersTo(client, secretCollection, before.slug),
        await answersTo(client, other.id, other.slug),
      ]);
      expect(visible).toContain("My usual.");
      for (const secret of [
        NOTE,
        COLLECTION_NAME,
        TAG,
        PRIVATE_TITLE,
        HIDDEN_TITLE,
        privateItem,
        sharedItem,
        alice.id,
        alice.email,
        bob.email,
        "storage_path",
        "cover_path",
        "user_id",
        "undecided",
        "hidden",
      ]) {
        expect(visible.includes(secret), secret).toBe(false);
      }
      const contents = await client
        .from("collection_items")
        .select("*")
        .eq("collection_id", secretCollection);
      expect(contents.data ?? []).toEqual([]);
    }

    // She was asked by now: saving what others see is an answer.
    as(alice);
    await setCollectionVisibility(secretCollection, "private");
    expect(await setCollectionVisibility(secretCollection, "public")).toEqual({ ok: true });
    expect(await getCollection(secretCollection)).toMatchObject({ itemCount: 2 });
  });

  it("goes with the collection, but stays in the library and in Community", async () => {
    const guide = await makeGuide(alice, [a1, b1], { public: true });
    as(alice);
    expect(await deleteCollection(guide.id)).toEqual({ ok: true });
    expect(await data.getPublicGuide(guide.slug)).toBeNull();
    expect(await answersTo(anonClient() as never, guide.id, guide.slug)).toEqual([]);
    const { data: posts } = await anonClient()
      .from("public_recommendations")
      .select("id")
      .in("id", [a1, b1]);
    expect(posts).toHaveLength(2);
    const { data: item } = await alice.client.from("items").select("id").eq("id", sharedItem);
    expect(item).toHaveLength(1);
  });

  it("can't be somebody else's things", async () => {
    as(bob);
    const theft = await createCollection({
      name: "Taken",
      description: "",
      kind: "manual",
      visibility: "public",
      itemIds: [privateItem],
    });
    expect(theft).toMatchObject({ ok: true, notAdded: true });
    if (!theft.ok) return;
    expect((await data.getPublicGuide(theft.slug))?.entries).toEqual([]);
    expect(JSON.stringify(theft)).not.toContain(PRIVATE_TITLE);
    await deleteCollection(theft.id);
  });
});

describe("editing", () => {
  it("saves sections, entries, notes and order together", async () => {
    const guide = await makeGuide(alice, [], { title: "Structured" });
    const [s1, s2] = [randomUUID(), randomUUID()];
    const recs = await data.searchRecommendations({ query: "", mine: true, offset: 0 });
    const byId = new Map(recs.recommendations.map((rec) => [rec.id, rec]));
    const everyone = await data.searchRecommendations({ query: "Bob", mine: false, offset: 0 });
    for (const rec of everyone.recommendations) byId.set(rec.id, rec);
    // Search never offers what isn't published.
    expect(byId.has(hidden)).toBe(false);

    let draft = addSection(addSection(draftFrom(guide), s1), s2);
    draft = updateSection(draft, s1, { title: "Breakfast", description: " Start slow. " });
    draft = updateSection(draft, s2, { title: "Late" });
    const [e1, e2, e3, e4] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    draft = addEntry(draft, byId.get(a1)!, e1, s2);
    draft = addEntry(draft, byId.get(b1)!, e2, s1);
    draft = addEntry(draft, byId.get(b2)!, e3, null);
    draft = addEntry(draft, byId.get(a2)!, e4, s1);
    draft = setEntryNote(draft, e2, "  Sit at the\u0007 bar.\r\nAsk for pie. ");
    const saved = await actions.saveGuide(guide.id, toSaveInput(draft, guide.revision));
    if (!saved.ok) throw new Error(saved.error);
    await setCollectionVisibility(guide.id, "public");

    let shown = await data.getPublicGuide(guide.slug);
    expect(shown?.sections).toEqual([
      { id: s1, title: "Breakfast", description: "Start slow." },
      { id: s2, title: "Late", description: null },
    ]);
    expect(shown?.entries.map((entry) => entry.id)).toEqual([e3, e2, e4, e1]);
    expect(shown?.entries[1].note).toBe("Sit at the bar.\nAsk for pie.");

    // Swap the sections, reorder within one, change a note, drop an entry.
    const next = saved.guide;
    const input = toSaveInput(draftFrom(next), next.revision);
    const entry = (id: string) => input.entries.find((candidate) => candidate.id === id)!;
    const edited = await actions.saveGuide(guide.id, {
      ...input,
      sections: [input.sections[1], input.sections[0]],
      entries: [entry(e1), entry(e4), { ...entry(e2), note: null }],
    });
    if (!edited.ok) throw new Error(edited.error);
    shown = await data.getPublicGuide(guide.slug);
    expect(shown?.sections.map((section) => section.title)).toEqual(["Late", "Breakfast"]);
    expect(shown?.entries.map((e) => e.id)).toEqual([e1, e4, e2]);
    expect(shown?.entries[2].note).toBeNull();

    // Deleting a section keeps what was in it.
    const last = toSaveInput(draftFrom(edited.guide), edited.guide.revision);
    const fewer = await actions.saveGuide(guide.id, {
      ...last,
      sections: last.sections.slice(0, 1),
      entries: last.entries.map((e) => (e.sectionId === s1 ? { ...e, sectionId: null } : e)),
    });
    expect(fewer.ok).toBe(true);
    shown = await data.getPublicGuide(guide.slug);
    expect(shown?.sections).toHaveLength(1);
    expect(shown?.entries).toHaveLength(3);
  });

  it("won't overwrite a newer version", async () => {
    const guide = await makeGuide(alice, [a1]);
    const input = toSaveInput(draftFrom(guide), guide.revision);
    const first = await actions.saveGuide(guide.id, { ...input, title: "From window one" });
    expect(first.ok).toBe(true);
    const second = await actions.saveGuide(guide.id, { ...input, title: "From window two" });
    expect(second).toMatchObject({ ok: false, conflict: true });
    expect((await data.getOwnGuide(guide.id))?.title).toBe("From window one");
  });

  it("saves all or nothing", async () => {
    const guide = await makeGuide(alice, [a1]);
    const input = toSaveInput(draftFrom(guide), guide.revision);
    const result = await actions.saveGuide(guide.id, {
      ...input,
      title: "Half saved?",
      entries: [
        ...input.entries,
        { id: randomUUID(), publicationId: hidden, sectionId: null, note: null },
      ],
    });
    expect(result.ok).toBe(false);
    const after = await data.getOwnGuide(guide.id);
    expect(after?.title).toBe("Best cafés");
    expect(after?.entries).toHaveLength(1);
    expect(after?.revision).toBe(guide.revision);
  });

  it("enforces limits in the database too", async () => {
    const guide = await makeGuide(alice, [a1]);
    const call = (values: Record<string, unknown>) =>
      alice.client.rpc("save_guide", {
        p_guide_id: guide.id,
        p_revision: guide.revision,
        p_title: "Fine",
        p_description: "",
        p_sections: [],
        p_entries: [],
        ...values,
      });
    const note = "x".repeat(1001);
    const bad = [
      { p_title: "  " },
      { p_title: "x".repeat(121) },
      { p_description: "x".repeat(2001) },
      { p_sections: [{ id: randomUUID(), title: " " }] },
      { p_sections: Array.from({ length: 31 }, () => ({ id: randomUUID(), title: "s" })) },
      { p_entries: [{ id: randomUUID(), publication_id: a1, note }] },
      { p_entries: Array.from({ length: 201 }, () => ({ id: randomUUID(), publication_id: a1 })) },
      { p_entries: [a1, a1].map((id) => ({ id: randomUUID(), publication_id: id })) },
      { p_entries: { id: randomUUID() } },
    ];
    for (const values of bad) {
      const { error } = await call(values);
      expect(error, JSON.stringify(values).slice(0, 80)).toBeTruthy();
    }
  });
});

describe("availability", () => {
  it("hides an unpublished recommendation and tells the owner", async () => {
    const rec = await publish(bob, { title: "Now you see it" });
    const guide = await makeGuide(alice, [rec, a1], { public: true });
    expect(await entryIds(guide.slug)).toEqual([rec, a1]);

    await setStatus(bob, rec, "unpublished");
    expect(await entryIds(guide.slug)).toEqual([a1]);
    as(alice);
    const own = await data.getOwnGuide(guide.id);
    expect(own).toMatchObject({ count: 1, unavailable: 1 });
    expect(own?.entries[0]).toMatchObject({
      publicationId: rec,
      recommendation: null,
      ownTitle: null,
    });
    // Its content isn't leaked to the guide's owner either.
    expect(JSON.stringify(own)).not.toContain("Now you see it");

    // The owner can still save around it.
    const kept = await actions.saveGuide(guide.id, toSaveInput(draftFrom(own!), own!.revision));
    expect(kept.ok).toBe(true);
    await setStatus(bob, rec, "published");
    expect(await entryIds(guide.slug)).toEqual([rec, a1]);
  });

  it("doesn't bring back a removed recommendation when it's published again", async () => {
    const rec = await publish(bob, { title: "Removed" });
    const guide = await makeGuide(alice, [rec, a1], { public: true });
    await setStatus(bob, rec, "unpublished");
    as(alice);
    const own = (await data.getOwnGuide(guide.id))!;
    const input = toSaveInput(draftFrom(own), own.revision);
    const removed = await actions.saveGuide(guide.id, {
      ...input,
      entries: input.entries.filter((entry) => entry.publicationId !== rec),
    });
    expect(removed.ok).toBe(true);
    await setStatus(bob, rec, "published");
    expect(await entryIds(guide.slug)).toEqual([a1]);
  });

  it("copes with deleted recommendations, keeping nothing about them", async () => {
    const rec = await publish(bob, { title: "Soon gone" });
    const guide = await makeGuide(alice, [rec, a1], { public: true });
    await bob.client.from("publications").delete().eq("id", rec);
    expect(await entryIds(guide.slug)).toEqual([a1]);
    as(alice);
    const own = await data.getOwnGuide(guide.id);
    expect(own?.entries[0]).toMatchObject({ publicationId: null, recommendation: null });
    const kept = await actions.saveGuide(guide.id, toSaveInput(draftFrom(own!), own!.revision));
    expect(kept.ok).toBe(true);
  });

  it("stays up when everything in it is gone, but isn't in Explore", async () => {
    const rec = await publish(bob, { title: "Only one" });
    const guide = await makeGuide(alice, [rec], { public: true });
    as(null);
    const listed = async (username?: string) =>
      (await data.listPublicGuides({ username, limit: 48 })).guides.some(
        ({ id }) => id === guide.id,
      );
    expect(await listed()).toBe(true);
    await setStatus(bob, rec, "unpublished");
    expect((await data.getPublicGuide(guide.slug))?.entries).toEqual([]);
    expect(await listed()).toBe(false);
    expect(await listed(alice.username)).toBe(true);
  });
});

describe("only the owner", () => {
  it("can see how it's arranged, change or delete a collection", async () => {
    const guide = await makeGuide(alice, [a1, a2], { public: true });
    const input = toSaveInput(draftFrom(guide), guide.revision);
    const details = { name: "Bob's now", description: "", visibility: "public" as const };
    as(bob);
    expect((await actions.saveGuide(guide.id, { ...input, title: "Bob's now" })).ok).toBe(false);
    expect((await updateCollection(guide.id, details)).ok).toBe(false);
    expect((await deleteCollection(guide.id)).ok).toBe(false);
    expect((await actions.setGuideCover(guide.id, { kind: "auto" })).ok).toBe(false);
    expect((await newCoverPath(guide.id, "png")).ok).toBe(false);
    const reads = await Promise.all([
      bob.client.from("collections").select("id").eq("id", guide.id),
      bob.client.from("collection_items").select("item_id").eq("collection_id", guide.id),
      bob.client.from("collection_stats").select("item_count").eq("collection_id", guide.id),
      bob.client.from("own_guides").select("id").eq("id", guide.id),
      bob.client.from("guide_sections").select("id").eq("guide_id", guide.id),
      bob.client.from("guide_entries").select("id").eq("guide_id", guide.id),
      bob.client.from("own_guide_entries").select("entry_id").eq("guide_id", guide.id),
    ]);
    for (const { data: rows } of reads) expect(rows).toEqual([]);
    as(alice);
    expect(await data.getOwnGuide(guide.id)).toMatchObject({ title: "Best cafés", revision: 2 });
  });

  it("and nobody signed out", async () => {
    const guide = await makeGuide(alice, [a1], { public: true });
    as(null);
    await expect(deleteCollection(guide.id)).rejects.toThrow("redirect:/login");
    const anon = anonClient();
    const reads = await Promise.all([
      anon.from("collections").select("*").limit(1),
      anon.from("collection_items").select("*").limit(1),
      anon.from("collection_stats").select("*").limit(1),
      anon.from("guide_sections").select("*").limit(1),
      anon.from("guide_entries").select("*").limit(1),
      anon.from("own_guides").select("*").limit(1),
      anon.from("own_guide_entries").select("*").limit(1),
    ]);
    for (const { error } of reads) expect(error?.code).toBe("42501");
    const save = await anon.rpc("save_guide", {
      p_guide_id: guide.id,
      p_revision: 2,
      p_title: "x",
      p_description: "",
      p_sections: [],
      p_entries: [],
    });
    expect(save.error?.code).toBe("42501");
    const show = await anon.rpc("show_in_collection", {
      p_collection_id: guide.id,
      p_item_ids: [privateItem],
    });
    expect(show.error?.code).toBe("42501");
    expect((await anon.rpc("search_recommendations", {})).error?.code).toBe("42501");
  });

  it("can't go around save_guide, even for their own", async () => {
    const guide = await makeGuide(alice, [a1]);
    const row = { id: randomUUID(), guide_id: guide.id, user_id: alice.id, position: 9 };
    const attempts = [
      alice.client.from("guide_entries").insert({ ...row, publication_id: hidden }),
      alice.client
        .from("guide_entries")
        .update({ publication_id: hidden })
        .eq("guide_id", guide.id),
      alice.client.from("guide_sections").insert({ ...row, title: "x" }),
      ...(
        [
          { slug: "taken" },
          { user_id: bob.id },
          { revision: 1 },
          { published_at: null },
          { changed_at: "2020-01-01" },
        ] as const
      ).map((values) =>
        alice.client
          .from("collections")
          .update(values as never)
          .eq("id", guide.id),
      ),
      alice.client
        .from("collection_items")
        .update({ hidden: false } as never)
        .eq("collection_id", guide.id),
    ];
    for (const { error } of await Promise.all(attempts)) expect(error?.code).toBe("42501");
  });

  it("can't smuggle in unpublished, unknown or other guides' things", async () => {
    const guide = await makeGuide(alice, [a1]);
    const theirs = await makeGuide(bob, [b1]);
    const bobSection = randomUUID();
    const withSection = await actions.saveGuide(theirs.id, {
      ...toSaveInput(draftFrom(theirs), theirs.revision),
      sections: [{ id: bobSection, title: "Bob's section", description: null }],
    });
    expect(withSection.ok).toBe(true);
    const bobHidden = await publish(bob, { title: "Bob's secret", status: "unpublished" });

    const save = (sections: object[], entries: object[]) =>
      alice.client.rpc("save_guide", {
        p_guide_id: guide.id,
        p_revision: guide.revision,
        p_title: "Forged",
        p_description: "",
        p_sections: sections as never,
        p_entries: entries as never,
      });
    const id = randomUUID();
    const forged = [
      save([], [{ id, publication_id: bobHidden }]),
      save([], [{ id, publication_id: hidden }]),
      save([], [{ id, publication_id: randomUUID() }]),
      save([], [{ id, publication_id: null }]),
      save([], [{ id, publication_id: privateItem }]),
      // Another guide's section, and another guide's entry id.
      save([], [{ id, publication_id: a2, section_id: bobSection }]),
      save([{ id: bobSection, title: "Taken over" }], []),
      save([], [{ id: theirs.entries[0].id, publication_id: a2 }]),
    ];
    for (const { error } of await Promise.all(forged)) expect(error).toBeTruthy();

    // An existing entry keeps its recommendation whatever is sent for it.
    const swapped = await save([], [{ id: guide.entries[0].id, publication_id: bobHidden }]);
    expect(swapped.error).toBeNull();
    as(alice);
    expect((await data.getOwnGuide(guide.id))?.entries[0].publicationId).toBe(a1);
    as(bob);
    expect(await data.getOwnGuide(theirs.id)).toMatchObject({
      sections: [{ id: bobSection, title: "Bob's section" }],
    });
  });
});

describe("covers", () => {
  it("are served only while published, and replaced files are removed", async () => {
    const guide = await makeGuide(alice, [a1, b1]);
    const target = await newCoverPath(guide.id, "png");
    if (!target.ok) throw new Error(target.error);
    const bucket = alice.client.storage.from("item-assets");
    const png = new Blob([new Uint8Array(makePng())], { type: "image/png" });
    expect((await bucket.upload(target.path, png)).error).toBeNull();
    const set = await actions.setGuideCover(guide.id, { kind: "upload", path: target.path });
    if (!set.ok) throw new Error(set.error);
    expect(set.guide.cover).toMatchObject({ width: 40, height: 40 });
    expect(set.guide.cover?.src).not.toContain(alice.id);

    const anon = anonClient();
    const file = () => anon.rpc("guide_cover_file", { p_guide_id: guide.id });
    const download = () => anon.storage.from("item-assets").download(target.path);
    expect((await file()).data).toEqual([]);
    expect((await download()).error).toBeTruthy();
    await setCollectionVisibility(guide.id, "public");
    expect((await file()).data?.[0]).toMatchObject({ mime_type: "image/png", is_public: true });
    expect((await download()).error).toBeNull();
    await setCollectionVisibility(guide.id, "private");
    expect((await file()).data).toEqual([]);
    expect((await anon.storage.from("item-assets").exists(target.path)).data).toBe(false);
    expect((await bob.client.storage.from("item-assets").exists(target.path)).data).toBe(false);
    // Its owner still has it.
    expect((await bucket.download(target.path)).error).toBeNull();

    // Not anyone else's folder or file, and nothing goes where covers used to be.
    const theft = await bob.client.storage
      .from("item-assets")
      .upload(`${alice.id}/collections/${guide.id}/cover-${randomUUID()}.png`, png);
    expect(theft.error).toBeTruthy();
    const stray = await alice.client.storage
      .from("guide-covers")
      .upload(`${alice.id}/${guide.id}/${randomUUID()}.png`, png);
    expect(stray.error).toBeTruthy();
    const path = await alice.client
      .from("collections")
      .update({ cover_path: `${bob.id}/collections/x/y.png`, cover_mime: "image/png" })
      .eq("id", guide.id);
    expect(path.error?.code).toBe("23514");

    // A recommendation's picture has to be from this guide.
    const outside = { kind: "recommendation", publicationId: a2 } as const;
    expect((await actions.setGuideCover(guide.id, outside)).ok).toBe(false);
    const inside = { kind: "recommendation", publicationId: b1 } as const;
    expect((await actions.setGuideCover(guide.id, inside)).ok).toBe(true);
    const { data: left } = await bucket.list(`${alice.id}/collections/${guide.id}`);
    expect(left).toEqual([]);
    // One of her own posts is the cover in her library as well.
    const own = { kind: "recommendation", publicationId: a1 } as const;
    expect((await actions.setGuideCover(guide.id, own)).ok).toBe(true);
    expect(await getCollection(guide.id)).toMatchObject({ coverItemId: sharedItem });
  });

  it("chosen while it was private are checked before others see them", async () => {
    const guide = await makeGuide(alice, [a1]);
    const files = alice.client.storage.from("item-assets");
    const anon = anonClient();
    const file = async () => (await anon.rpc("guide_cover_file", { p_guide_id: guide.id })).data;
    // Written past the app, which would have looked at it.
    const put = async (body: Blob) => {
      const target = await newCoverPath(guide.id, "png");
      if (!target.ok) throw new Error(target.error);
      expect((await files.upload(target.path, body)).error).toBeNull();
      await alice.client
        .from("collections")
        .update({ cover_path: target.path })
        .eq("id", guide.id)
        .throwOnError();
    };
    await put(new Blob(["<svg onload=alert(1)>"], { type: "image/png" }));
    expect((await setCollectionVisibility(guide.id, "public")).ok).toBe(true);
    expect(await file()).toEqual([]);
    await setCollectionVisibility(guide.id, "private");
    await put(new Blob([new Uint8Array(makePng())], { type: "image/png" }));
    expect((await setCollectionVisibility(guide.id, "public")).ok).toBe(true);
    expect((await file())?.[0]).toMatchObject({ mime_type: "image/png", is_public: true });
    expect(await deleteCollection(guide.id)).toEqual({ ok: true });
    expect((await files.list(`${alice.id}/collections/${guide.id}`)).data).toEqual([]);
  });

  it("must really be images", async () => {
    const guide = await makeGuide(alice, [a1]);
    const target = await newCoverPath(guide.id, "png");
    if (!target.ok) throw new Error(target.error);
    const fake = new Blob(["<svg onload=alert(1)>"], { type: "image/png" });
    await alice.client.storage.from("item-assets").upload(target.path, fake);
    expect((await actions.setGuideCover(guide.id, { kind: "upload", path: target.path })).ok).toBe(
      false,
    );
    expect(
      (await actions.setGuideCover(guide.id, { kind: "upload", path: "../../etc/passwd" })).ok,
    ).toBe(false);
  });
});

describe("lists", () => {
  it("shows all of a profile's public collections and no other, newest first, in pages", async () => {
    // A person of their own, so other tests' collections don't count here.
    const cara = await onboard("gd-cara", "Cara Guides");
    try {
      const rec = await publish(cara, { title: "Cara's pick" });
      const made: string[] = [];
      for (let n = 0; n < 4; n += 1) {
        made.push((await makeGuide(cara, [rec], { title: `Guide ${n}`, public: true })).id);
      }
      await makeGuide(cara, [rec], { title: "Private guide" });
      const { username } = cara;
      const first = await data.listPublicGuides({ username, limit: 3 });
      expect(first.hasMore).toBe(true);
      const second = await data.listPublicGuides({ username, limit: 3, offset: 3 });
      expect(second.hasMore).toBe(false);
      expect([...first.guides, ...second.guides].map((guide) => guide.id)).toEqual(
        [...made].reverse(),
      );
      expect(await data.countPublicGuides(username)).toBe(4);

      // Explore: everyone's, with their real authors; a like moves one up.
      as(null);
      const recent = await actions.loadPublicGuides({ username: null, sort: "recent", offset: 0 });
      if (!recent.ok) throw new Error(recent.error);
      expect(recent.guides[0]).toMatchObject({ title: "Guide 3", author: { username } });
      expect(recent.guides.some((guide) => guide.title === "Private guide")).toBe(false);
      await bob.client.from("recommendation_likes").insert({ publication_id: rec });
      const popular = await actions.loadPublicGuides({
        username: null,
        sort: "popular",
        offset: 0,
      });
      if (!popular.ok) throw new Error(popular.error);
      const likes = popular.guides.map((guide) => guide.likes);
      expect(likes).toEqual([...likes].sort((a, b) => b - a));
      expect(popular.guides.find((guide) => guide.id === made[0])?.likes).toBe(1);
      expect(
        (await actions.loadPublicGuides({ username: "a,b", sort: "recent", offset: 0 })).ok,
      ).toBe(false);
    } finally {
      await deleteUser(cara.id);
    }
    // Nothing is left behind by a deleted account.
    const { data: orphans } = await anonClient()
      .from("public_guides")
      .select("id")
      .eq("author_username", cara.username);
    expect(orphans).toEqual([]);
  });

  it("searches published recommendations by title and person, treating wildcards as text", async () => {
    as(alice);
    const find = async (query: string, mine = false) =>
      (await data.searchRecommendations({ query, mine, offset: 0 })).recommendations.map(
        (rec) => rec.id,
      );
    expect(await find(`@${bob.username}`)).toContain(b1);
    expect(await find("tide bak", true)).toEqual([a2]);
    expect(await find("Bob's Diner", true)).toEqual([]);
    expect(await find("%_%", true)).toEqual([]);
    expect(await find(HIDDEN_TITLE)).toEqual([]);
  });
});
