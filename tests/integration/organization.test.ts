import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, deleteUser, signedInUser } from "./helpers";

/**
 * Stage 7: tags, collections, smart collections and library search, checked
 * against the local database as real users (Row Level Security applies).
 */

type User = Awaited<ReturnType<typeof signedInUser>>;

let alice: User;
let bob: User;

async function addItem(user: User, values: Record<string, unknown> = {}) {
  const { data, error } = await user.client
    .from("items")
    .insert({ type: "note", title: "A note", description: "A note", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function addTag(user: User, name: string) {
  const { data, error } = await user.client.from("tags").insert({ name }).select("id").single();
  if (error) throw error;
  return data.id;
}

async function addCollection(user: User, values: Record<string, unknown> = {}) {
  const { data, error } = await user.client
    .from("collections")
    .insert({ name: "Trip", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

/** Runs the library search as a user and returns the matching ids in order. */
async function search(user: User, args: Record<string, unknown> = {}) {
  const { data, error } = await user.client.rpc("search_library", args);
  if (error) throw error;
  return { ids: (data ?? []).map((row) => row.id), total: Number(data?.[0]?.total ?? 0) };
}

beforeAll(async () => {
  alice = await signedInUser("org-alice");
  bob = await signedInUser("org-bob");
});

afterAll(async () => {
  await Promise.all([alice && deleteUser(alice.id), bob && deleteUser(bob.id)]);
});

describe("tags", () => {
  it("creates, renames and deletes tags, with no duplicates per user", async () => {
    const id = await addTag(alice, "Vegetarian");
    const duplicate = await alice.client.from("tags").insert({ name: "vegetarian" });
    expect(duplicate.error?.code).toBe("23505");
    // Another user can have the same name.
    await addTag(bob, "Vegetarian");

    const renamed = await alice.client
      .from("tags")
      .update({ name: "Veggie" })
      .eq("id", id)
      .select("name")
      .single();
    expect(renamed.data?.name).toBe("Veggie");

    const removed = await alice.client.from("tags").delete().eq("id", id).select("id");
    expect(removed.data).toHaveLength(1);
  });

  it("applies several tags to an item, removes one and counts uses", async () => {
    const item = await addItem(alice);
    const a = await addTag(alice, "Quick");
    const b = await addTag(alice, "Dinner");
    const linked = await alice.client.from("item_tags").insert([
      { item_id: item, tag_id: a },
      { item_id: item, tag_id: b },
    ]);
    expect(linked.error).toBeNull();
    // The same tag twice on one item is impossible.
    const again = await alice.client.from("item_tags").insert({ item_id: item, tag_id: a });
    expect(again.error?.code).toBe("23505");

    await alice.client.from("item_tags").delete().eq("item_id", item).eq("tag_id", b);
    const { data } = await alice.client
      .from("tag_counts")
      .select("id, item_count")
      .in("id", [a, b]);
    const counts = Object.fromEntries((data ?? []).map((row) => [row.id, row.item_count]));
    expect(counts).toEqual({ [a]: 1, [b]: 0 });
  });

  it("deleting a tag keeps the items", async () => {
    const item = await addItem(alice, { title: "Kept after tag delete" });
    const tag = await addTag(alice, "Temporary");
    await alice.client.from("item_tags").insert({ item_id: item, tag_id: tag });
    await alice.client.from("tags").delete().eq("id", tag);
    const { data } = await alice.client.from("items").select("id").eq("id", item);
    expect(data).toHaveLength(1);
    const links = await alice.client.from("item_tags").select("tag_id").eq("item_id", item);
    expect(links.data).toEqual([]);
  });

  it("keeps tags private and never links across users", async () => {
    const aliceTag = await addTag(alice, "Private label");
    const aliceItem = await addItem(alice);
    const bobItem = await addItem(bob);

    expect((await bob.client.from("tags").select("id").eq("id", aliceTag)).data).toEqual([]);
    expect((await bob.client.from("tag_counts").select("id").eq("id", aliceTag)).data).toEqual([]);
    // Bob can't tag his item with Alice's tag, or Alice's item with his tag.
    const cross = await bob.client.from("item_tags").insert({ item_id: bobItem, tag_id: aliceTag });
    expect(cross.error).not.toBeNull();
    const bobTag = await addTag(bob, "Mine");
    const cross2 = await bob.client
      .from("item_tags")
      .insert({ item_id: aliceItem, tag_id: bobTag });
    expect(cross2.error).not.toBeNull();
    // Rename and delete of someone else's tag change nothing.
    const rename = await bob.client
      .from("tags")
      .update({ name: "Hacked" })
      .eq("id", aliceTag)
      .select("id");
    expect(rename.data).toEqual([]);
    const remove = await bob.client.from("tags").delete().eq("id", aliceTag).select("id");
    expect(remove.data).toEqual([]);
  });
});

describe("collections", () => {
  it("creates a manual collection, adds and removes items, without duplicates", async () => {
    const collection = await addCollection(alice, { description: "Lisbon in May" });
    const one = await addItem(alice, { title: "Pastéis de Belém" });
    const two = await addItem(alice, { title: "Tram 28" });

    const added = await alice.client.from("collection_items").insert([
      { collection_id: collection, item_id: one },
      { collection_id: collection, item_id: two },
    ]);
    expect(added.error).toBeNull();
    const duplicate = await alice.client
      .from("collection_items")
      .insert({ collection_id: collection, item_id: one });
    expect(duplicate.error?.code).toBe("23505");

    const stats = await alice.client
      .from("collection_stats")
      .select("item_count")
      .eq("collection_id", collection)
      .single();
    expect(stats.data?.item_count).toBe(2);

    await alice.client
      .from("collection_items")
      .delete()
      .eq("collection_id", collection)
      .eq("item_id", two);
    expect((await search(alice, { p_state: "kept", p_collection_id: collection })).ids).toEqual([
      one,
    ]);
  });

  it("lets an item live in several collections", async () => {
    const item = await addItem(alice);
    const a = await addCollection(alice, { name: "A" });
    const b = await addCollection(alice, { name: "B" });
    await alice.client.from("collection_items").insert([
      { collection_id: a, item_id: item },
      { collection_id: b, item_id: item },
    ]);
    const { data } = await alice.client
      .from("collection_items")
      .select("collection_id")
      .eq("item_id", item);
    expect(data?.map((row) => row.collection_id).sort()).toEqual([a, b].sort());
  });

  it("edits name and description, and touches updated_at when items change", async () => {
    const collection = await addCollection(alice, { name: "Before" });
    const first = await alice.client
      .from("collections")
      .select("updated_at")
      .eq("id", collection)
      .single();
    const edited = await alice.client
      .from("collections")
      .update({ name: "After", description: "New words" })
      .eq("id", collection)
      .select("name, description")
      .single();
    expect(edited.data).toEqual({ name: "After", description: "New words" });

    await new Promise((resolve) => setTimeout(resolve, 20));
    await alice.client
      .from("collection_items")
      .insert({ collection_id: collection, item_id: await addItem(alice) });
    const after = await alice.client
      .from("collections")
      .select("updated_at")
      .eq("id", collection)
      .single();
    expect(after.data!.updated_at > first.data!.updated_at).toBe(true);
  });

  it("reorders items, keeping saves after the reordered ones in place", async () => {
    const collection = await addCollection(alice);
    const ids: string[] = [];
    for (const title of ["one", "two", "three", "four"]) {
      const id = await addItem(alice, { title });
      ids.push(id);
      await alice.client
        .from("collection_items")
        .insert({ collection_id: collection, item_id: id });
    }
    const initial = (
      await search(alice, { p_state: "kept", p_collection_id: collection, p_sort: "position" })
    ).ids;
    // Newest additions come first.
    expect(initial).toEqual([...ids].reverse());

    // Swap the first two only (as the page does with what it has loaded).
    const swapped = [initial[1], initial[0]];
    const { error } = await alice.client.rpc("reorder_collection", {
      p_collection_id: collection,
      p_item_ids: swapped,
    });
    expect(error).toBeNull();
    const reordered = (
      await search(alice, { p_state: "kept", p_collection_id: collection, p_sort: "position" })
    ).ids;
    expect(reordered).toEqual([initial[1], initial[0], initial[2], initial[3]]);
  });

  it("deleting a collection keeps its items", async () => {
    const collection = await addCollection(alice);
    const item = await addItem(alice, { title: "Survivor" });
    await alice.client
      .from("collection_items")
      .insert({ collection_id: collection, item_id: item });
    const removed = await alice.client
      .from("collections")
      .delete()
      .eq("id", collection)
      .select("id");
    expect(removed.data).toHaveLength(1);
    expect((await alice.client.from("items").select("id").eq("id", item)).data).toHaveLength(1);
  });

  it("isolates collections and membership between users", async () => {
    const aliceCollection = await addCollection(alice, { name: "Alice only" });
    const aliceItem = await addItem(alice);
    const bobItem = await addItem(bob);
    const bobCollection = await addCollection(bob);

    expect(
      (await bob.client.from("collections").select("id").eq("id", aliceCollection)).data,
    ).toEqual([]);
    // Bob's item into Alice's collection, and Alice's item into Bob's: both fail.
    const intoTheirs = await bob.client
      .from("collection_items")
      .insert({ collection_id: aliceCollection, item_id: bobItem });
    expect(intoTheirs.error).not.toBeNull();
    const theirsIntoMine = await bob.client
      .from("collection_items")
      .insert({ collection_id: bobCollection, item_id: aliceItem });
    expect(theirsIntoMine.error).not.toBeNull();

    const edit = await bob.client
      .from("collections")
      .update({ name: "Hacked" })
      .eq("id", aliceCollection)
      .select("id");
    expect(edit.data).toEqual([]);
    const remove = await bob.client
      .from("collections")
      .delete()
      .eq("id", aliceCollection)
      .select("id");
    expect(remove.data).toEqual([]);
    // Searching by someone else's collection finds nothing.
    await alice.client
      .from("collection_items")
      .insert({ collection_id: aliceCollection, item_id: aliceItem });
    expect((await search(bob, { p_state: "kept", p_collection_id: aliceCollection })).ids).toEqual(
      [],
    );
    // Reordering someone else's collection changes nothing.
    const { data: changed } = await bob.client.rpc("reorder_collection", {
      p_collection_id: aliceCollection,
      p_item_ids: [aliceItem],
    });
    expect(changed).toBe(0);
  });

  it("only accepts uploaded covers from the owner's own collection folder", async () => {
    const collection = await addCollection(alice);
    const mine = await alice.client
      .from("collections")
      .update({ cover_path: `${alice.id}/collections/${collection}/cover-1.webp` })
      .eq("id", collection);
    expect(mine.error).toBeNull();
    const theirs = await alice.client
      .from("collections")
      .update({ cover_path: `${bob.id}/collections/${collection}/cover-1.webp` })
      .eq("id", collection);
    expect(theirs.error?.code).toBe("23514");
    // A cover item must be one of the owner's own items.
    const bobItem = await addItem(bob);
    const foreignItem = await alice.client
      .from("collections")
      .update({ cover_item_id: bobItem })
      .eq("id", collection);
    expect(foreignItem.error).not.toBeNull();
  });

  it("are public or private, as their owner says, and theirs alone to look after", async () => {
    const collection = await addCollection(alice, { name: "Alice shows this" });
    const read = async () => {
      const { data } = await alice.client
        .from("collections")
        .select("visibility, slug, published_at, revision, updated_at")
        .eq("id", collection)
        .single();
      return data!;
    };
    const before = await read();
    expect(before).toMatchObject({ visibility: "public" });
    for (const visibility of ["private", "public"]) {
      const { error } = await alice.client
        .from("collections")
        .update({ visibility })
        .eq("id", collection);
      expect(error).toBeNull();
      // Neither its address, first date nor version changes with it.
      const { slug, published_at, revision } = before;
      expect(await read()).toMatchObject({ visibility, slug, published_at, revision });
      // What it holds and its settings are its owner's to read, also while it's public.
      const theirs = await bob.client.from("collections").select("id").eq("id", collection);
      expect(theirs.data).toEqual([]);
    }
  });

  it("can't change who owns a collection or what kind it is", async () => {
    const collection = await addCollection(alice);
    const owner = await alice.client
      .from("collections")
      .update({ user_id: bob.id } as never)
      .eq("id", collection);
    expect(owner.error?.code).toBe("42501");
    const kind = await alice.client
      .from("collections")
      .update({ kind: "smart" } as never)
      .eq("id", collection);
    expect(kind.error?.code).toBe("42501");
  });
});

describe("smart collections", () => {
  it("validates rules in the database", async () => {
    const bad = [
      { kind: "smart", rules: null },
      { kind: "smart", rules: {} },
      { kind: "smart", rules: { types: ["spaceship"] } },
      { kind: "smart", rules: { owner: "me" } },
      { kind: "smart", rules: { savedWithinDays: 0 } },
      { kind: "manual", rules: { types: ["recipe"] } },
    ];
    for (const values of bad) {
      const { error } = await alice.client.from("collections").insert({ name: "Bad", ...values });
      expect(error?.code, JSON.stringify(values)).toBe("23514");
    }
  });

  it("can't hold hand-picked items", async () => {
    const smart = await addCollection(alice, { kind: "smart", rules: { types: ["recipe"] } });
    const { error } = await alice.client
      .from("collection_items")
      .insert({ collection_id: smart, item_id: await addItem(alice) });
    expect(error?.code).toBe("23514");
  });

  it("matches rules and updates automatically as items change", async () => {
    const veg = await addTag(alice, "Veg rule");
    const recipe = await addItem(alice, { type: "recipe", title: "Dal" });
    const other = await addItem(alice, { type: "recipe", title: "Steak" });
    await alice.client.from("item_tags").insert({ item_id: recipe, tag_id: veg });

    const rules = { p_types: ["recipe"], p_tag_ids: [veg] };
    expect((await search(alice, rules)).ids).toEqual([recipe]);

    // Tagging another recipe adds it without touching the collection.
    await alice.client.from("item_tags").insert({ item_id: other, tag_id: veg });
    expect((await search(alice, rules)).ids.sort()).toEqual([recipe, other].sort());
    // Moving one to Trash removes it.
    await alice.client
      .from("items")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", other);
    expect((await search(alice, rules)).ids).toEqual([recipe]);
    // Bob running the same rules sees none of Alice's items.
    expect((await search(bob, rules)).ids).toEqual([]);
  });

  it("filters by source platform, favorite, date and status", async () => {
    const yt = await addItem(alice, {
      type: "video",
      title: "Knife skills",
      original_url: "https://www.youtube.com/watch?v=abc123",
      is_favorite: true,
      status: "completed",
    });
    const ids = (args: Record<string, unknown>) => search(alice, args).then((r) => r.ids);
    expect(await ids({ p_platforms: ["youtube"] })).toContain(yt);
    expect(await ids({ p_platforms: ["tiktok"] })).not.toContain(yt);
    expect(await ids({ p_favorite: true })).toContain(yt);
    expect(await ids({ p_favorite: false })).not.toContain(yt);
    expect(await ids({ p_statuses: ["completed"] })).toContain(yt);
    expect(await ids({ p_statuses: ["saved"] })).not.toContain(yt);
    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    expect(await ids({ p_saved_after: hourAgo })).toContain(yt);
    expect(await ids({ p_saved_before: hourAgo })).not.toContain(yt);
  });
});

describe("search_library", () => {
  let searchUser: User;
  let tagged: string;

  beforeAll(async () => {
    searchUser = await signedInUser("org-search");
    tagged = await addItem(searchUser, {
      type: "article",
      title: "Running in the rain",
      description: "How to keep warm",
      notes: "Ask Priya about shoes",
      original_url: "https://blog.example.org/rain-running",
      source: "Trail Weekly",
      metadata: { insights: { summary: "Layering tips for wet marathons" } },
    });
    const tag = await addTag(searchUser, "Cardio");
    await searchUser.client.from("item_tags").insert({ item_id: tagged, tag_id: tag });
    for (let i = 0; i < 5; i += 1) {
      await addItem(searchUser, { title: `Filler ${String.fromCharCode(69 - i)}` });
    }
    await addItem(searchUser, {
      title: "Archived run",
      archived_at: new Date().toISOString(),
    });
  });

  afterAll(async () => {
    if (searchUser) await deleteUser(searchUser.id);
  });

  it("searches titles, descriptions, notes, URLs, sources, summaries and tags", async () => {
    for (const term of [
      "rain",
      "warm",
      "priya",
      "blog.example",
      "trail weekly",
      "marathons",
      "cardio",
    ]) {
      const words = term.split(" ");
      const { ids } = await search(searchUser, { p_terms: words });
      expect(ids, term).toContain(tagged);
    }
    // Full-text stemming: "runs" finds "Running".
    expect((await search(searchUser, { p_terms: ["runs"] })).ids).toContain(tagged);
    expect((await search(searchUser, { p_terms: ["rain", "zebra"] })).ids).toEqual([]);
  });

  it("doesn't mind accents, in what's typed or in what's saved", async () => {
    const user = await signedInUser("org-accents");
    try {
      const accented = await addItem(user, { type: "place", title: "Pastéis de Belém" });
      const plain = await addItem(user, { type: "recipe", title: "Tiramisu" });
      const tag = await addTag(user, "Café");
      await user.client.from("item_tags").insert({ item_id: plain, tag_id: tag });
      for (const [typed, found] of [
        ["belem", accented],
        ["belém", accented],
        ["pasteis", accented],
        ["tiramisù", plain],
        ["cafe", plain],
      ]) {
        expect((await search(user, { p_terms: [typed] })).ids, typed).toEqual([found]);
      }
      expect((await search(user, { p_terms: ["belem", "tiramisu"] })).ids).toEqual([]);
    } finally {
      await deleteUser(user.id);
    }
  });

  it("combines filters and handles archive status", async () => {
    expect((await search(searchUser, { p_terms: ["run"] })).ids).toEqual([tagged]);
    const kept = await search(searchUser, { p_state: "kept", p_terms: ["run"] });
    expect(kept.total).toBe(2);
    const archived = await search(searchUser, { p_state: "archived" });
    expect(archived.total).toBe(1);
    expect(
      (await search(searchUser, { p_types: ["article"], p_platforms: ["web"], p_terms: ["rain"] }))
        .ids,
    ).toEqual([tagged]);
    expect((await search(searchUser, { p_types: ["note"], p_terms: ["rain"] })).ids).toEqual([]);
  });

  it("sorts and paginates", async () => {
    const all = await search(searchUser, { p_sort: "title", p_limit: 100 });
    expect(all.total).toBe(6);
    const titles = await searchUser.client.from("items").select("id, title").in("id", all.ids);
    const byId = new Map((titles.data ?? []).map((row) => [row.id, row.title]));
    const ordered = all.ids.map((id) => byId.get(id)!);
    expect(ordered).toEqual(
      [...ordered].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
    );

    const first = await search(searchUser, { p_sort: "oldest", p_limit: 2 });
    const second = await search(searchUser, { p_sort: "oldest", p_limit: 2, p_offset: 2 });
    expect(first.ids).toHaveLength(2);
    expect(second.ids).toHaveLength(2);
    expect(first.ids.some((id) => second.ids.includes(id))).toBe(false);
    expect(first.total).toBe(6);

    const recent = await search(searchUser, { p_sort: "recent", p_limit: 100 });
    expect(recent.ids).toEqual(
      [...(await search(searchUser, { p_sort: "oldest", p_limit: 100 })).ids].reverse(),
    );
  });

  it("is only callable by signed-in users and only returns their own items", async () => {
    const anonymous = await anonClient().rpc("search_library", {});
    expect(anonymous.error?.code).toBe("42501");
    expect((await search(alice, { p_terms: ["priya"] })).ids).toEqual([]);
  });
});
