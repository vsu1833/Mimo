import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, deleteUser, makePng, signedInUser, uniqueUsername } from "./helpers";

/**
 * Stage 10: public recommendations against the local database as real users,
 * so Row Level Security, triggers, storage policies and the public view all
 * apply. A recommendation is a separate, approved snapshot: these tests check
 * that only it becomes public, never the saved item, its note, tags,
 * collections or private files.
 */

type User = Awaited<ReturnType<typeof signedInUser>> & { username: string };

let alice: User;
let bob: User;
let newcomer: Awaited<ReturnType<typeof signedInUser>>;

const PRIVATE_NOTE = "secret-note-7f3a: door code 4412";
const PRIVATE_TAG = "secret-tag-91bd";
const PRIVATE_COLLECTION = "secret-collection-c0de";

async function onboard(label: string): Promise<User> {
  const user = await signedInUser(label);
  const username = uniqueUsername(label.replace(/-/g, "_"));
  const { error } = await user.client
    .from("profiles")
    .update({ username, display_name: label, onboarded_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) throw error;
  return { ...user, username };
}

beforeAll(async () => {
  alice = await onboard("pub-alice");
  bob = await onboard("pub-bob");
  newcomer = await signedInUser("pub-new");
});

afterAll(async () => {
  await Promise.all([alice, bob, newcomer].filter(Boolean).map((user) => deleteUser(user.id)));
});

async function addItem(user: User, values: Record<string, unknown>) {
  const { data, error } = await user.client
    .from("items")
    .insert({ type: "place", title: "Café Lumen", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function publish(user: User, values: Record<string, unknown>) {
  return user.client
    .from("publications")
    .insert({ type: "place", title: "Café Lumen", ...values })
    .select("id, status, published_at")
    .single();
}

async function publicView(id: string) {
  const { data, error } = await anonClient()
    .from("public_recommendations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

describe("publishing each kind of recommendation", () => {
  it("publishes a restaurant, a movie, a book, a recipe and a quote", async () => {
    const cases = [
      {
        type: "place",
        title: "Café Lumen",
        details: { place_category: "Café", city: "Lisbon", address: "Rua Nova 3" },
      },
      { type: "movie", title: "Arrival", details: { year: "2016", director: "Denis Villeneuve" } },
      { type: "book", title: "Piranesi", details: { author: "Susanna Clarke", pages: "272" } },
      {
        type: "recipe",
        title: "Shakshuka",
        details: { cuisine: "Tunisian", ingredients: ["6 eggs", "1 can tomatoes"] },
      },
      {
        type: "quote",
        title: "On attention",
        description: "Attention is the rarest form of generosity.",
        details: { attribution: "Simone Weil" },
      },
      { type: "image", title: "Fog over the bay", details: {} },
    ];
    for (const values of cases) {
      const itemId = await addItem(alice, {
        type: values.type,
        title: values.title,
        notes: PRIVATE_NOTE,
        review: `Loved ${values.title}`,
        rating: 10,
      });
      const { data, error } = await publish(alice, { ...values, item_id: itemId });
      expect(error).toBeNull();
      expect(data?.status).toBe("published");
      expect(data?.published_at).toBeTruthy();

      const row = await publicView(data!.id);
      expect(row?.title).toBe(values.title);
      expect(row?.type).toBe(values.type);
      // What someone thinks of it is what their library says.
      expect(row).toMatchObject({ caption: `Loved ${values.title}`, rating: 10 });
      expect(row?.author_username).toBe(alice.username);
      expect(row?.details).toEqual(values.details);
    }
  });

  it("only lets people with a finished profile publish", async () => {
    const { error } = await newcomer.client
      .from("publications")
      .insert({ type: "note", title: "Hello" })
      .select("id")
      .single();
    expect(error?.code).toBe("23514");
  });

  it("allows only approved details for each type", async () => {
    const reject = async (values: Record<string, unknown>) =>
      (await publish(alice, values)).error?.code;
    // Coordinates could reveal where someone lives: never shareable.
    expect(await reject({ details: { latitude: "38.7" } })).toBe("23514");
    expect(await reject({ details: { director: "Someone" } })).toBe("23514");
    expect(await reject({ details: { city: 42 } })).toBe("23514");
    expect(await reject({ details: { city: "" } })).toBe("23514");
    expect(await reject({ type: "note", title: "x", details: { notes: PRIVATE_NOTE } })).toBe(
      "23514",
    );
    expect(await reject({ rating: 11 })).toBe("23514");
    expect(await reject({ source_url: "javascript:alert(1)" })).toBe("23514");
    expect(await reject({ source: "Somewhere" })).toBe("23514");
  });
});

describe("the public read model", () => {
  let itemId: string;
  let publicationId: string;

  beforeAll(async () => {
    itemId = await addItem(alice, {
      type: "movie",
      title: "Columbus",
      description: "A quiet film about architecture.",
      notes: PRIVATE_NOTE,
      original_url: "https://example.com/columbus",
    });
    const { data: tag } = await alice.client
      .from("tags")
      .insert({ name: PRIVATE_TAG })
      .select("id")
      .single();
    await alice.client.from("item_tags").insert({ item_id: itemId, tag_id: tag!.id });
    const { data: collection } = await alice.client
      .from("collections")
      .insert({ name: PRIVATE_COLLECTION, visibility: "private" })
      .select("id")
      .single();
    await alice.client
      .from("collection_items")
      .insert({ collection_id: collection!.id, item_id: itemId });

    const { data } = await publish(alice, {
      type: "movie",
      title: "Columbus",
      item_id: itemId,
      caption: "Every frame is a building.",
      details: { year: "2017" },
    });
    publicationId = data!.id;
  });

  it("is viewable signed out, with only allow-listed columns", async () => {
    const row = await publicView(publicationId);
    expect(row).not.toBeNull();
    expect(Object.keys(row!).sort()).toEqual(
      [
        "author_avatar_path",
        "author_display_name",
        "author_username",
        "caption",
        // Whose picture it is, when it isn't the author's.
        "cover_credit",
        "cover_credit_url",
        "cover_height",
        "cover_id",
        "cover_width",
        "description",
        "details",
        // How far its author got with it, if they show that.
        "experience",
        // Stage 11: its place on the author's Taste Board (public by design).
        "featured_position",
        "id",
        // Stage 12: public like and comment totals (counts only, never who).
        "like_count",
        "comment_count",
        "published_at",
        "rating",
        "source",
        "source_url",
        "title",
        "type",
      ].sort(),
    );
  });

  it("never exposes the note, tags, collections or the saved item", async () => {
    const { data } = await anonClient().from("public_recommendations").select("*");
    const everything = JSON.stringify(data);
    expect(everything).not.toContain(PRIVATE_NOTE);
    expect(everything).not.toContain(PRIVATE_TAG);
    expect(everything).not.toContain(PRIVATE_COLLECTION);
    expect(everything).not.toContain(itemId);
    expect(everything).not.toContain(alice.id);
    // Not published, so not shared, even though the item has them.
    expect(everything).not.toContain("A quiet film about architecture.");
    expect(everything).not.toContain("example.com/columbus");
  });

  it("keeps the saved item and the tables themselves private", async () => {
    const anon = anonClient();
    expect((await anon.from("items").select("id").eq("id", itemId)).data ?? []).toEqual([]);
    const table = await anon.from("publications").select("id");
    expect(table.error ?? table.data?.length).toBeTruthy();
    expect(
      (await bob.client.from("publications").select("id").eq("id", publicationId)).data,
    ).toEqual([]);
    expect((await bob.client.from("items").select("id").eq("id", itemId)).data).toEqual([]);
    // The view can't be used to reach the private columns.
    const sneaky = await anon
      .from("public_recommendations")
      .select("item_id")
      .eq("id", publicationId);
    expect(sneaky.error).not.toBeNull();
  });

  it("lists a person's recommendations newest first", async () => {
    const { data } = await anonClient()
      .from("public_recommendations")
      .select("id, published_at")
      .eq("author_username", alice.username)
      .order("published_at", { ascending: false });
    expect(data?.length).toBeGreaterThan(1);
    const times = (data ?? []).map((row) => row.published_at!);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it("publishing doesn't change the saved item", async () => {
    const { data } = await alice.client
      .from("items")
      .select("title, notes, description")
      .eq("id", itemId)
      .single();
    expect(data).toEqual({
      title: "Columbus",
      notes: PRIVATE_NOTE,
      description: "A quiet film about architecture.",
    });
  });

  it("later private edits don't reach the recommendation", async () => {
    await alice.client
      .from("items")
      .update({ title: "Columbus (private rename)", notes: "another private thought" })
      .eq("id", itemId);
    const row = await publicView(publicationId);
    expect(row?.title).toBe("Columbus");
    expect(JSON.stringify(row)).not.toContain("another private thought");
  });
});

describe("managing a recommendation", () => {
  it("edits, unpublishes and republishes without touching the item", async () => {
    const itemId = await addItem(alice, { type: "book", title: "Stoner", notes: PRIVATE_NOTE });
    const { data } = await publish(alice, { type: "book", title: "Stoner", item_id: itemId });
    const id = data!.id;
    const firstPublished = data!.published_at!;

    const edit = await alice.client
      .from("publications")
      .update({ description: "Quietly devastating.", details: { author: "John Williams" } })
      .eq("id", id)
      .select("description")
      .single();
    expect(edit.data?.description).toBe("Quietly devastating.");
    expect((await publicView(id))?.description).toBe("Quietly devastating.");

    await alice.client.from("publications").update({ status: "unpublished" }).eq("id", id);
    expect(await publicView(id)).toBeNull();
    expect(
      (await bob.client.from("public_recommendations").select("id").eq("id", id)).data,
    ).toEqual([]);
    // Still there for its owner.
    const own = await alice.client.from("publications").select("status").eq("id", id).single();
    expect(own.data?.status).toBe("unpublished");

    await new Promise((resolve) => setTimeout(resolve, 20));
    await alice.client.from("publications").update({ status: "published" }).eq("id", id);
    const again = await publicView(id);
    expect(again).not.toBeNull();
    expect(new Date(again!.published_at!).getTime()).toBeGreaterThan(
      new Date(firstPublished).getTime(),
    );

    const item = await alice.client.from("items").select("title, notes").eq("id", itemId).single();
    expect(item.data).toEqual({ title: "Stoner", notes: PRIVATE_NOTE });
  });

  it("can't change the type or the saved item it came from", async () => {
    const itemId = await addItem(alice, { type: "game", title: "Outer Wilds" });
    const otherItem = await addItem(alice, { type: "game", title: "Tunic" });
    const { data } = await publish(alice, { type: "game", title: "Outer Wilds", item_id: itemId });
    const typeChange = await alice.client
      .from("publications")
      .update({ type: "movie" })
      .eq("id", data!.id);
    expect(typeChange.error).not.toBeNull();
    const itemChange = await alice.client
      .from("publications")
      .update({ item_id: otherItem })
      .eq("id", data!.id);
    expect(itemChange.error).not.toBeNull();
  });

  it("allows one recommendation per saved item", async () => {
    const itemId = await addItem(alice, { type: "movie", title: "Paterson" });
    expect(
      (await publish(alice, { type: "movie", title: "Paterson", item_id: itemId })).error,
    ).toBeNull();
    expect(
      (await publish(alice, { type: "movie", title: "Paterson", item_id: itemId })).error?.code,
    ).toBe("23505");
  });

  it("deleting a recommendation keeps the saved item", async () => {
    const itemId = await addItem(alice, { type: "recipe", title: "Dal", notes: PRIVATE_NOTE });
    const { data } = await publish(alice, { type: "recipe", title: "Dal", item_id: itemId });
    const removed = await alice.client
      .from("publications")
      .delete()
      .eq("id", data!.id)
      .select("id");
    expect(removed.data).toHaveLength(1);
    expect(await publicView(data!.id)).toBeNull();
    const item = await alice.client.from("items").select("id, notes").eq("id", itemId).single();
    expect(item.data?.notes).toBe(PRIVATE_NOTE);
  });

  it("deleting the saved item keeps the recommendation but unlinks it", async () => {
    const itemId = await addItem(alice, { type: "place", title: "Bar Termini" });
    const { data } = await publish(alice, { type: "place", title: "Bar Termini", item_id: itemId });
    await alice.client.from("items").delete().eq("id", itemId);
    const own = await alice.client
      .from("publications")
      .select("item_id, status")
      .eq("id", data!.id)
      .single();
    expect(own.data).toEqual({ item_id: null, status: "published" });
    expect((await publicView(data!.id))?.title).toBe("Bar Termini");
  });
});

describe("other people", () => {
  let publicationId: string;
  let itemId: string;

  beforeAll(async () => {
    itemId = await addItem(alice, { type: "movie", title: "Aftersun" });
    const { data } = await publish(alice, { type: "movie", title: "Aftersun", item_id: itemId });
    publicationId = data!.id;
  });

  it("can't edit, unpublish or delete someone else's recommendation", async () => {
    const edit = await bob.client
      .from("publications")
      .update({ caption: "hijacked" })
      .eq("id", publicationId)
      .select("id");
    expect(edit.data ?? []).toEqual([]);
    const hide = await bob.client
      .from("publications")
      .update({ status: "unpublished" })
      .eq("id", publicationId)
      .select("id");
    expect(hide.data ?? []).toEqual([]);
    const remove = await bob.client
      .from("publications")
      .delete()
      .eq("id", publicationId)
      .select("id");
    expect(remove.data ?? []).toEqual([]);
    const row = await publicView(publicationId);
    expect(row?.caption).toBeNull();
  });

  it("can't publish someone else's saved item or publish as them", async () => {
    const borrowed = await publish(bob, { type: "movie", title: "Aftersun", item_id: itemId });
    expect(borrowed.error?.code).toBe("23503");
    const spoofed = await bob.client
      .from("publications")
      .insert({ type: "note", title: "x", user_id: alice.id } as never)
      .select("id");
    expect(spoofed.error).not.toBeNull();
  });

  it("signed-out visitors can't write anything", async () => {
    const anon = anonClient();
    expect(
      (await anon.from("publications").insert({ type: "note", title: "x" })).error,
    ).not.toBeNull();
    const update = await anon
      .from("publications")
      .update({ caption: "x" })
      .eq("id", publicationId)
      .select("id");
    expect(update.error ?? update.data?.length).toBeTruthy();
  });
});

describe("images", () => {
  let publicationId: string;
  let mediaPath: string;
  let mediaId: string;
  let privatePath: string;

  beforeAll(async () => {
    const itemId = await addItem(alice, { type: "image", title: "Harbour at dawn" });
    // The private original, as saved in Stage 5.
    privatePath = `${alice.id}/${randomUUID()}/thumb.png`;
    const png = makePng();
    const privateUpload = await alice.client.storage
      .from("item-assets")
      .upload(privatePath, png, { contentType: "image/png" });
    expect(privateUpload.error).toBeNull();
    await alice.client.from("item_assets").insert({
      item_id: itemId,
      kind: "thumbnail",
      storage_path: privatePath,
      mime_type: "image/png",
      byte_size: png.length,
    });

    const { data } = await publish(alice, {
      type: "image",
      title: "Harbour at dawn",
      item_id: itemId,
    });
    publicationId = data!.id;
    // The approved public copy.
    mediaPath = `${alice.id}/${publicationId}/${randomUUID()}.png`;
    const upload = await alice.client.storage
      .from("publication-media")
      .upload(mediaPath, png, { contentType: "image/png" });
    expect(upload.error).toBeNull();
    const media = await alice.client
      .from("publication_media")
      .insert({
        publication_id: publicationId,
        storage_path: mediaPath,
        mime_type: "image/png",
        byte_size: png.length,
        width: 40,
        height: 40,
      })
      .select("id")
      .single();
    expect(media.error).toBeNull();
    mediaId = media.data!.id;
  });

  it("serves the approved copy publicly while published", async () => {
    const row = await publicView(publicationId);
    expect(row?.cover_id).toBe(mediaId);
    const file = await anonClient().rpc("publication_media_file", { p_media_id: mediaId });
    expect(file.data?.[0]?.is_public).toBe(true);
    const download = await anonClient().storage.from("publication-media").download(mediaPath);
    expect(download.error).toBeNull();
    expect(download.data?.size).toBeGreaterThan(0);
  });

  it("keeps the private original private", async () => {
    const anon = await anonClient().storage.from("item-assets").download(privatePath);
    expect(anon.data).toBeNull();
    const other = await bob.client.storage.from("item-assets").download(privatePath);
    expect(other.data).toBeNull();
    // Nothing public points at the private path.
    const { data } = await anonClient().from("public_recommendations").select("*");
    expect(JSON.stringify(data)).not.toContain(privatePath);
  });

  it("hides the image as soon as the recommendation is unpublished", async () => {
    await alice.client
      .from("publications")
      .update({ status: "unpublished" })
      .eq("id", publicationId);
    const file = await anonClient().rpc("publication_media_file", { p_media_id: mediaId });
    expect(file.data ?? []).toEqual([]);
    const anon = await anonClient().storage.from("publication-media").download(mediaPath);
    expect(anon.data).toBeNull();
    const other = await bob.client.storage.from("publication-media").download(mediaPath);
    expect(other.data).toBeNull();
    // The owner still has it.
    const own = await alice.client.rpc("publication_media_file", { p_media_id: mediaId });
    expect(own.data?.[0]?.is_public).toBe(false);
    await alice.client.from("publications").update({ status: "published" }).eq("id", publicationId);
  });

  it("only lets owners upload into their own recommendation folders", async () => {
    const png = makePng();
    const intoAlice = await bob.client.storage
      .from("publication-media")
      .upload(`${alice.id}/${publicationId}/${randomUUID()}.png`, png, {
        contentType: "image/png",
      });
    expect(intoAlice.error).not.toBeNull();
    // Bob's own folder, but Alice's recommendation id.
    const borrowed = await bob.client.storage
      .from("publication-media")
      .upload(`${bob.id}/${publicationId}/${randomUUID()}.png`, png, { contentType: "image/png" });
    expect(borrowed.error).not.toBeNull();
    // A file that isn't an approved image type.
    const html = await alice.client.storage
      .from("publication-media")
      .upload(`${alice.id}/${publicationId}/${randomUUID()}.html`, "<b>x</b>", {
        contentType: "text/html",
      });
    expect(html.error).not.toBeNull();
  });

  it("rejects image records that point outside the recommendation's folder", async () => {
    const outside = await alice.client.from("publication_media").insert({
      publication_id: publicationId,
      storage_path: privatePath,
      mime_type: "image/png",
      byte_size: 10,
    });
    expect(outside.error?.code).toBe("23514");
    const notMine = await bob.client.from("publication_media").insert({
      publication_id: publicationId,
      storage_path: `${bob.id}/${publicationId}/x.png`,
      mime_type: "image/png",
      byte_size: 10,
    });
    expect(notMine.error).not.toBeNull();
  });

  it("removing the recommendation removes its image records", async () => {
    await alice.client.storage.from("publication-media").remove([mediaPath]);
    await alice.client.from("publications").delete().eq("id", publicationId);
    const media = await alice.client.from("publication_media").select("id").eq("id", mediaId);
    expect(media.data).toEqual([]);
    const file = await anonClient().rpc("publication_media_file", { p_media_id: mediaId });
    expect(file.data ?? []).toEqual([]);
  });
});
