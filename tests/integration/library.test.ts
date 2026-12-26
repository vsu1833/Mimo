import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, deleteUser, signedInUser, url } from "./helpers";

type User = Awaited<ReturnType<typeof signedInUser>>;

let alice: User;
let bob: User;
let aliceItemId: string;

/** Inserts an item as a user and returns its id. */
async function addItem(user: User, values: Record<string, unknown> = {}) {
  const { data, error } = await user.client
    .from("items")
    .insert({ type: "note", title: "A note", description: "A note", ...values })
    .select("id, user_id")
    .single();
  if (error) throw error;
  return data;
}

beforeAll(async () => {
  alice = await signedInUser("lib-alice");
  bob = await signedInUser("lib-bob");
  aliceItemId = (
    await addItem(alice, {
      title: "Secret recipe",
      description: "Grandma's lemon tart",
      notes: "for Sunday",
      metadata: { attribution: "Grandma Rose" },
    })
  ).id;
});

afterAll(async () => {
  await Promise.all([alice && deleteUser(alice.id), bob && deleteUser(bob.id)]);
});

describe("items: ownership", () => {
  it("assigns the signed-in user as owner and makes items private by default", async () => {
    const item = await addItem(alice);
    expect(item.user_id).toBe(alice.id);
    const { data } = await alice.client
      .from("items")
      .select("is_favorite, archived_at, deleted_at, status, metadata")
      .eq("id", item.id)
      .single();
    expect(data).toEqual({
      is_favorite: false,
      archived_at: null,
      deleted_at: null,
      status: "saved",
      metadata: {},
    });
  });

  it("doesn't let a client choose the owner", async () => {
    const { error } = await alice.client
      .from("items")
      .insert({ type: "note", title: "x", user_id: bob.id });
    expect(error?.code).toBe("42501");
  });

  it("doesn't let the owner, id or creation date change", async () => {
    for (const patch of [
      { user_id: bob.id },
      { id: crypto.randomUUID() },
      { created_at: "2000-01-01" },
    ]) {
      const { error } = await alice.client.from("items").update(patch).eq("id", aliceItemId);
      expect(error?.code).toBe("42501");
    }
  });
});

describe("items: isolation between users", () => {
  it("hides one user's items from another", async () => {
    const { data, error } = await bob.client.from("items").select("id").eq("id", aliceItemId);
    expect(error).toBeNull();
    expect(data).toEqual([]);
    const { data: all } = await bob.client.from("items").select("user_id");
    expect(all?.every((row) => row.user_id === bob.id)).toBe(true);
  });

  it("doesn't find another user's items through search", async () => {
    const { data } = await bob.client
      .from("items")
      .select("id")
      .ilike("search_text", "%lemon tart%");
    expect(data).toEqual([]);
  });

  it("doesn't let another user edit, trash or delete them", async () => {
    const { data: updated } = await bob.client
      .from("items")
      .update({ title: "hacked", deleted_at: new Date().toISOString() })
      .eq("id", aliceItemId)
      .select("id");
    expect(updated).toEqual([]);
    const { data: deleted } = await bob.client
      .from("items")
      .delete()
      .eq("id", aliceItemId)
      .select("id");
    expect(deleted).toEqual([]);

    const { data } = await alice.client
      .from("items")
      .select("title, deleted_at")
      .eq("id", aliceItemId)
      .single();
    expect(data).toEqual({ title: "Secret recipe", deleted_at: null });
  });

  it("gives signed-out visitors nothing", async () => {
    const anon = anonClient();
    for (const table of [
      "items",
      "tags",
      "item_tags",
      "collections",
      "collection_items",
      "item_assets",
    ] as const) {
      const { data, error } = await anon.from(table).select("*").limit(1);
      expect(data ?? [], table).toEqual([]);
      expect(error?.code, table).toBe("42501");
    }
    const counts = await anon.from("library_type_counts").select("*");
    expect(counts.data ?? []).toEqual([]);
    expect(counts.error?.code).toBe("42501");
    const { error } = await anon.from("items").insert({ type: "note", title: "x" });
    expect(error?.code).toBe("42501");
  });

  it("counts only the user's own items", async () => {
    await addItem(bob, { type: "book", title: "Bob's book" });
    const { data: bobCounts } = await bob.client.from("library_type_counts").select("type, active");
    expect(bobCounts).toEqual([{ type: "book", active: 1 }]);
    const { data: aliceCounts } = await alice.client
      .from("library_type_counts")
      .select("type, active");
    expect(aliceCounts?.some((row) => row.type === "book")).toBe(false);
  });
});

describe("items: validation", () => {
  it.each([
    ["an unknown type", { type: "spaceship" }],
    ["an empty title", { title: "   " }],
    ["a title over 300 characters", { title: "a".repeat(301) }],
    ["a non-http link", { original_url: "javascript:alert(1)" }],
    ["a non-http thumbnail", { thumbnail_url: "data:image/png;base64,AAAA" }],
    ["metadata that isn't an object", { metadata: [1, 2, 3] }],
    ["an unknown status", { status: "done" }],
    ["notes over 5,000 characters", { notes: "a".repeat(5001) }],
  ])("rejects %s", async (_label, values) => {
    const { error } = await alice.client
      .from("items")
      .insert({ type: "note", title: "ok", ...values });
    expect(error?.code).toBe("23514");
  });

  it("accepts every supported content type", async () => {
    const types = [
      "article",
      "website",
      "social_post",
      "video",
      "image",
      "pdf",
      "note",
      "quote",
      "recipe",
      "place",
      "movie",
      "tv_show",
      "book",
      "game",
      "product",
      "workout",
      "guide",
      "event",
    ];
    const { error } = await alice.client
      .from("items")
      .insert(types.map((type) => ({ type, title: `A ${type}` })));
    expect(error).toBeNull();
  });
});

describe("items: search and platform columns", () => {
  it("indexes title, text, notes and metadata values for search", async () => {
    for (const term of ["secret", "lemon tart", "sunday", "grandma rose"]) {
      const { data } = await alice.client
        .from("items")
        .select("id")
        .ilike("search_text", `%${term}%`);
      expect(
        data?.map((row) => row.id),
        term,
      ).toContain(aliceItemId);
    }
  });

  it("treats LIKE wildcards in a search literally", async () => {
    const { id } = await addItem(alice, { title: "Discount 100% off" });
    const { data } = await alice.client.from("items").select("id").ilike("search_text", "%100\\%%");
    expect(data?.map((row) => row.id)).toEqual([id]);
  });

  it("derives the platform from the source and link", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ type: "video", source: "YouTube" }, "youtube"],
      [{ type: "video", original_url: "https://youtu.be/abc" }, "youtube"],
      [{ type: "social_post", original_url: "https://www.instagram.com/p/x" }, "instagram"],
      [{ type: "movie" }, "film"],
      [{ type: "quote" }, "note"],
      [{ type: "article", original_url: "https://example.com" }, "web"],
    ];
    for (const [values, platform] of cases) {
      const { id } = await addItem(alice, { title: "p", ...values });
      const { data } = await alice.client.from("items").select("platform").eq("id", id).single();
      expect(data?.platform, JSON.stringify(values)).toBe(platform);
    }
  });
});

describe("tags, collections and assets", () => {
  it("keeps tag names unique per user, ignoring case", async () => {
    const first = await alice.client.from("tags").insert({ name: "Baking" });
    expect(first.error).toBeNull();
    const duplicate = await alice.client.from("tags").insert({ name: "baking" });
    expect(duplicate.error?.code).toBe("23505");
    // Another user can use the same name.
    const bobs = await bob.client.from("tags").insert({ name: "Baking" });
    expect(bobs.error).toBeNull();
  });

  it("only links a user's own items and tags", async () => {
    const { data: bobTag } = await bob.client
      .from("tags")
      .insert({ name: "Stolen" })
      .select("id")
      .single();
    const { error } = await bob.client
      .from("item_tags")
      .insert({ item_id: aliceItemId, tag_id: bobTag!.id });
    // The item doesn't belong to Bob, so the composite foreign key fails.
    expect(error?.code).toBe("23503");
  });

  it("only adds a user's own items to their own collections", async () => {
    const { data: bobCollection } = await bob.client
      .from("collections")
      .insert({ name: "Bob's trip" })
      .select("id")
      .single();
    const { error } = await bob.client
      .from("collection_items")
      .insert({ collection_id: bobCollection!.id, item_id: aliceItemId });
    expect(error?.code).toBe("23503");

    const { data: aliceSees } = await alice.client
      .from("collections")
      .select("id")
      .eq("id", bobCollection!.id);
    expect(aliceSees).toEqual([]);
  });

  it("links items, tags and collections for their owner and cleans up on delete", async () => {
    const { id: itemId } = await addItem(alice, { title: "To organize" });
    const { data: tag } = await alice.client
      .from("tags")
      .insert({ name: "Organize" })
      .select("id")
      .single();
    const { data: collection } = await alice.client
      .from("collections")
      .insert({ name: "Weekend" })
      .select("id")
      .single();
    expect(
      (await alice.client.from("item_tags").insert({ item_id: itemId, tag_id: tag!.id })).error,
    ).toBeNull();
    expect(
      (
        await alice.client
          .from("collection_items")
          .insert({ collection_id: collection!.id, item_id: itemId })
      ).error,
    ).toBeNull();

    await alice.client.from("items").delete().eq("id", itemId);
    const { data: links } = await alice.client.from("item_tags").select("*").eq("item_id", itemId);
    const { data: members } = await alice.client
      .from("collection_items")
      .select("*")
      .eq("item_id", itemId);
    expect(links).toEqual([]);
    expect(members).toEqual([]);
  });

  it("only records assets inside the owner's folder, for their own items", async () => {
    const asset = {
      item_id: aliceItemId,
      kind: "image",
      mime_type: "image/png",
    };
    const ownFolder = await alice.client
      .from("item_assets")
      .insert({ ...asset, storage_path: `${alice.id}/a.png` });
    expect(ownFolder.error).toBeNull();
    const otherFolder = await alice.client
      .from("item_assets")
      .insert({ ...asset, storage_path: `${bob.id}/a.png` });
    expect(otherFolder.error?.code).toBe("23514");
    const otherItem = await bob.client
      .from("item_assets")
      .insert({ ...asset, storage_path: `${bob.id}/b.png` });
    expect(otherItem.error?.code).toBe("23503");
  });
});

describe("storage: item assets are private", () => {
  const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
    type: "image/png",
  });

  it("lets the owner upload and read their own files", async () => {
    const path = `${alice.id}/private.png`;
    const upload = await alice.client.storage.from("item-assets").upload(path, png);
    expect(upload.error).toBeNull();
    const download = await alice.client.storage.from("item-assets").download(path);
    expect(download.error).toBeNull();
  });

  it("hides files from other users and signed-out visitors", async () => {
    const path = `${alice.id}/private.png`;
    expect((await bob.client.storage.from("item-assets").download(path)).error).not.toBeNull();
    expect((await anonClient().storage.from("item-assets").download(path)).error).not.toBeNull();
    const { data: listing } = await bob.client.storage.from("item-assets").list(alice.id);
    expect(listing).toEqual([]);
    // The bucket isn't public, so a public URL doesn't serve the file.
    const response = await fetch(`${url()}/storage/v1/object/public/item-assets/${path}`);
    expect(response.ok).toBe(false);
  });

  it("doesn't let other users write into someone else's folder", async () => {
    const upload = await bob.client.storage
      .from("item-assets")
      .upload(`${alice.id}/intruder.png`, png);
    expect(upload.error).not.toBeNull();
    const { data: removed } = await bob.client.storage
      .from("item-assets")
      .remove([`${alice.id}/private.png`]);
    expect(removed ?? []).toEqual([]);
  });

  it("rejects file types that aren't images or PDFs", async () => {
    const svg = new Blob(["<svg xmlns='http://www.w3.org/2000/svg'/>"], {
      type: "image/svg+xml",
    });
    const upload = await alice.client.storage.from("item-assets").upload(`${alice.id}/x.svg`, svg);
    expect(upload.error).not.toBeNull();
  });
});

describe("saving (Stage 5)", () => {
  const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
    type: "image/png",
  });

  it("stores the original file name and only allowed file types and sizes", async () => {
    const asset = { item_id: aliceItemId, kind: "image", storage_path: `${alice.id}/n/a.png` };
    const named = await alice.client
      .from("item_assets")
      .insert({ ...asset, mime_type: "image/png", byte_size: 1000, file_name: "Trip photo.png" })
      .select("file_name")
      .single();
    expect(named.error).toBeNull();
    expect(named.data?.file_name).toBe("Trip photo.png");

    for (const bad of [
      { storage_path: `${alice.id}/n/b.svg`, mime_type: "image/svg+xml" },
      { storage_path: `${alice.id}/n/c.html`, mime_type: "text/html" },
      { storage_path: `${alice.id}/n/d.png`, mime_type: "image/png", byte_size: 26214401 },
      { storage_path: `${alice.id}/n/e.png`, mime_type: "image/png", file_name: "../../x.png" },
      { storage_path: `${alice.id}/n/f.png`, mime_type: "image/png", file_name: "" },
    ]) {
      const { error } = await alice.client.from("item_assets").insert({ ...asset, ...bad });
      expect(error?.code, JSON.stringify(bad)).toBe("23514");
    }
  });

  it("doesn't let asset records be changed after they're created", async () => {
    const { error } = await alice.client
      .from("item_assets")
      .update({ storage_path: `${alice.id}/n/other.png` })
      .eq("storage_path", `${alice.id}/n/a.png`);
    expect(error?.code).toBe("42501");
  });

  it("hides one user's asset records from another", async () => {
    const { data } = await bob.client.from("item_assets").select("id");
    expect(data).toEqual([]);
    const { data: own } = await alice.client.from("item_assets").select("id");
    expect(own?.length).toBeGreaterThan(0);
  });

  it("makes saved files write-once", async () => {
    const path = `${alice.id}/write-once/original.png`;
    expect((await alice.client.storage.from("item-assets").upload(path, png)).error).toBeNull();
    const replace = await alice.client.storage
      .from("item-assets")
      .upload(path, new Blob(["<html>"], { type: "image/png" }), { upsert: true });
    expect(replace.error).not.toBeNull();
    const update = await alice.client.storage
      .from("item-assets")
      .update(path, new Blob(["<html>"], { type: "image/png" }));
    expect(update.error).not.toBeNull();
    const { data } = await alice.client.storage.from("item-assets").download(path);
    expect(new Uint8Array(await data!.arrayBuffer())[0]).toBe(137);
    // Deleting your own file still works.
    const { data: removed } = await alice.client.storage.from("item-assets").remove([path]);
    expect(removed?.length).toBe(1);
  });

  it("finds an already saved link by its normalized address", async () => {
    const canonical = "https://www.youtube.com/watch?v=stage5test";
    const first = await addItem(alice, {
      type: "video",
      title: "A video",
      original_url: "https://youtu.be/stage5test?si=x",
      canonical_url: canonical,
      source: "YouTube",
    });
    const { data: found } = await alice.client
      .from("items")
      .select("id")
      .eq("canonical_url", canonical)
      .is("deleted_at", null);
    expect(found?.map((row) => row.id)).toEqual([first.id]);
    // Another user saving the same link doesn't see Alice's copy.
    const { data: bobs } = await bob.client
      .from("items")
      .select("id")
      .eq("canonical_url", canonical);
    expect(bobs).toEqual([]);
    // Saving it again on purpose is allowed.
    const again = await addItem(alice, {
      type: "video",
      title: "A video",
      canonical_url: canonical,
      original_url: canonical,
    });
    expect(again.id).not.toBe(first.id);
  });

  it("rejects links that aren't http(s)", async () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "ftp://example.com"]) {
      const { error } = await alice.client
        .from("items")
        .insert({ type: "article", title: "x", original_url: bad });
      expect(error?.code, bad).toBe("23514");
    }
  });
});

describe("noticing that something changed elsewhere", () => {
  const mark = async (user: User) => {
    const { data, error } = await user.client.rpc("whats_current").single();
    if (error) throw error;
    return data.library;
  };

  it("gives a different mark after every kind of change to one's own things", async () => {
    const { client } = alice;
    let last = await mark(alice);
    const after = async (what: string) => {
      const now = await mark(alice);
      expect(now, what).not.toBe(last);
      last = now;
    };
    const add = async (
      table: "tags" | "collections" | "publications",
      values: Record<string, unknown>,
    ) => {
      const { data, error } = await client
        .from(table)
        .insert(values as never)
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    };
    const ok = async (change: PromiseLike<{ error: unknown }>) =>
      expect((await change).error).toBeNull();

    const { id: item } = await addItem(alice, { title: "Saved on the phone" });
    await after("a save");
    await ok(client.from("items").update({ is_favorite: true }).eq("id", item));
    await after("a favorite");
    const tag = await add("tags", { name: "Phone" });
    await ok(client.from("item_tags").insert({ item_id: item, tag_id: tag }));
    await after("a tag on it");
    await ok(client.from("tags").update({ name: "Telephone" }).eq("id", tag));
    await after("the tag's name");
    await ok(client.from("item_tags").delete().eq("item_id", item).eq("tag_id", tag));
    await after("the tag taken off");
    const collection = await add("collections", { name: "From the phone" });
    await after("a collection");
    await ok(client.from("collection_items").insert({ collection_id: collection, item_id: item }));
    await after("a save in it");
    await ok(client.from("collections").update({ name: "On the phone" }).eq("id", collection));
    await after("its name");
    await ok(client.from("collections").delete().eq("id", collection));
    await after("the collection gone");
    await ok(client.from("items").update({ deleted_at: new Date().toISOString() }).eq("id", item));
    await after("in the trash");
    await ok(client.from("items").delete().eq("id", item));
    await after("gone for good");
    await ok(client.from("profiles").update({ bio: "New here" }).eq("id", alice.id));
    await after("the profile");
  });

  it("stays the same until then, whatever others do", async () => {
    const before = await mark(alice);
    await addItem(bob, { title: "Bob's own" });
    expect(await mark(alice)).toBe(before);
    expect(await mark(bob)).not.toBe(before);
  });

  it("tells signed-out visitors nothing", async () => {
    const { data, error } = await anonClient().rpc("whats_current");
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
});

describe("the newest of each kind", () => {
  const newest = async (user: User, types: string[], each: number) => {
    const { data, error } = await user.client
      .rpc("newest_of_each", { p_types: types, p_each: each })
      .select("type, title, created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data.map(({ type, title }) => `${type}: ${title}`);
  };

  it("gives the last few of every kind asked for, without what was put away", async () => {
    const user = await signedInUser("lib-shelves");
    try {
      for (const title of ["Oldest", "Older", "Newer", "Newest"]) {
        await addItem(user, { type: "movie", title });
      }
      await addItem(user, { type: "book", title: "Only one" });
      await addItem(user, { type: "game", title: "Not asked for" });
      await addItem(user, {
        type: "movie",
        title: "Archived",
        archived_at: new Date().toISOString(),
      });
      await addItem(user, {
        type: "book",
        title: "Thrown away",
        deleted_at: new Date().toISOString(),
      });
      expect(await newest(user, ["movie", "book"], 2)).toEqual([
        "book: Only one",
        "movie: Newest",
        "movie: Newer",
      ]);
      // Only their own: nobody else gets these.
      const bobs = await newest(bob, ["movie", "book"], 12);
      expect(bobs.filter((line) => /: (Old|New|Only)/.test(line))).toEqual([]);
    } finally {
      await deleteUser(user.id);
    }
  });

  it("isn't there for signed-out visitors", async () => {
    const { error } = await anonClient().rpc("newest_of_each", { p_types: ["movie"] });
    expect(error?.code).toBe("42501");
  });
});

describe("public profiles don't expose library items", () => {
  it("returns no items for a signed-out visitor, even with a known id", async () => {
    const { data } = await anonClient().from("items").select("id").eq("id", aliceItemId);
    expect(data ?? []).toEqual([]);
  });
});
