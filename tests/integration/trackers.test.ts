import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { processItem } from "@/features/enrichment/pipeline";
import type { ItemDetails } from "@/features/library/details";
import { anonClient, deleteUser, fakeAi, makePng, signedInUser } from "./helpers";

/**
 * Stage 8: recipe and place tracking (rating, tried/visited dates, details)
 * against the local database as real users, so Row Level Security applies.
 * The AI provider is a test double; no request leaves the machine.
 */

type User = Awaited<ReturnType<typeof signedInUser>>;
type Db = Parameters<typeof processItem>[0];

let alice: User;
let bob: User;

const db = (user: User) => user.client as unknown as Db;

beforeAll(async () => {
  alice = await signedInUser("track-alice");
  bob = await signedInUser("track-bob");
});

afterAll(async () => {
  await Promise.all([alice && deleteUser(alice.id), bob && deleteUser(bob.id)]);
});

async function addItem(user: User, values: Record<string, unknown>) {
  const { data, error } = await user.client
    .from("items")
    .insert({ type: "recipe", title: "Lemon tart", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function search(user: User, args: Record<string, unknown> = {}) {
  const { data, error } = await user.client.rpc("search_library", args);
  if (error) throw error;
  return (data ?? []).map((row) => row.id);
}

const recipeProvider = (details: ItemDetails, title = "Lemon tart") =>
  fakeAi({ type: "recipe", confidence: 0.95, title, details });

describe("ratings and tried/visited dates", () => {
  it("saves a 1–10 rating and a date, and clears them", async () => {
    const id = await addItem(alice, {});
    const rated = await alice.client
      .from("items")
      .update({ rating: 9, status: "completed", completed_on: "2026-11-02" })
      .eq("id", id)
      .select("rating, status, completed_on")
      .single();
    expect(rated.data).toEqual({ rating: 9, status: "completed", completed_on: "2026-11-02" });

    const cleared = await alice.client
      .from("items")
      .update({ rating: null, status: "saved", completed_on: null })
      .eq("id", id)
      .select("rating, completed_on")
      .single();
    expect(cleared.data).toEqual({ rating: null, completed_on: null });
  });

  it("rejects ratings outside 1–10 and impossible dates", async () => {
    const id = await addItem(alice, {});
    for (const patch of [{ rating: 0 }, { rating: 11 }, { completed_on: "1800-01-01" }]) {
      const { error } = await alice.client.from("items").update(patch).eq("id", id);
      expect(error?.code, JSON.stringify(patch)).toBe("23514");
    }
  });

  it("sorts by rating (unrated last) and filters by status", async () => {
    const tag = randomUUID().slice(0, 8);
    const low = await addItem(alice, { title: `Low ${tag}`, rating: 2, status: "completed" });
    const none = await addItem(alice, { title: `None ${tag}` });
    const high = await addItem(alice, { title: `High ${tag}`, rating: 5, status: "completed" });
    const base = { p_state: "active", p_types: ["recipe"], p_terms: [tag.toLowerCase()] };

    expect(await search(alice, { ...base, p_sort: "rating" })).toEqual([high, low, none]);
    expect(await search(alice, { ...base, p_statuses: ["saved", "in_progress"] })).toEqual([none]);
    expect(await search(alice, { ...base, p_statuses: ["completed"], p_sort: "rating" })).toEqual([
      high,
      low,
    ]);
  });
});

describe("privacy", () => {
  it("keeps recipes and places, with their locations, private to their owner", async () => {
    const recipe = await addItem(alice, { rating: 5, notes: "Family recipe" });
    const place = await addItem(alice, {
      type: "place",
      title: "Café Lua",
      metadata: { details: { latitude: "38.71", longitude: "-9.14", address: "Rua A 1" } },
    });

    const read = await bob.client.from("items").select("id, metadata").in("id", [recipe, place]);
    expect(read.data).toEqual([]);

    const edit = await bob.client
      .from("items")
      .update({ rating: 1, status: "completed", completed_on: "2026-01-01" })
      .in("id", [recipe, place])
      .select("id");
    expect(edit.data).toEqual([]);

    expect(await search(bob, { p_state: "active", p_types: ["recipe", "place"] })).not.toContain(
      place,
    );
    const anonymous = await anonClient().from("items").select("id").in("id", [recipe, place]);
    expect(anonymous.data ?? []).toEqual([]);

    // Still intact for Alice.
    const mine = await alice.client.from("items").select("rating").eq("id", recipe).single();
    expect(mine.data?.rating).toBe(5);
  });

  it("can't point a cover at another user's files", async () => {
    const mine = await addItem(alice, {});
    const theirs = await addItem(bob, {});
    const path = `${bob.id}/${theirs}/cover-${randomUUID()}.png`;
    const upload = await alice.client.storage
      .from("item-assets")
      .upload(path, new Blob([new Uint8Array(makePng())], { type: "image/png" }));
    expect(upload.error).not.toBeNull();

    const asset = await alice.client.from("item_assets").insert({
      item_id: mine,
      kind: "thumbnail",
      storage_path: path,
      mime_type: "image/png",
    });
    expect(asset.error).not.toBeNull();
  });

  it("accepts the cover lock but no unknown lock names", async () => {
    const id = await addItem(alice, { locked_fields: ["details", "cover"] });
    expect(id).toBeTruthy();
    const { error } = await alice.client
      .from("items")
      .update({ locked_fields: ["cover", "rating"] })
      .eq("id", id);
    expect(error?.code).toBe("23514");
  });
});

describe("reprocessing", () => {
  it("never overwrites recipe details, ratings or status the person edited", async () => {
    const path = `${alice.id}/${randomUUID()}/original.png`;
    const upload = await alice.client.storage
      .from("item-assets")
      .upload(path, new Blob([new Uint8Array(makePng())], { type: "image/png" }));
    expect(upload.error).toBeNull();
    const id = await addItem(alice, { title: "photo.png", source: "Upload" });
    const asset = await alice.client.from("item_assets").insert({
      item_id: id,
      kind: "image",
      storage_path: path,
      mime_type: "image/png",
    });
    expect(asset.error).toBeNull();

    // First pass: details come from the (fake) AI.
    await processItem(db(alice), alice.id, id, {
      provider: recipeProvider({ servings: "2", ingredients: ["100 g flour"] }),
    });
    const first = await alice.client.from("items").select("metadata").eq("id", id).single();
    expect((first.data?.metadata as { details: unknown }).details).toEqual({
      servings: "2",
      ingredients: ["100 g flour"],
    });

    // The person corrects the recipe (as the recipe editor does), rates it and marks it tried.
    const edited = {
      servings: "4",
      ingredients: ["200 g flour", "2 lemons"],
      instructions: ["Bake."],
    };
    const { data: current } = await alice.client
      .from("items")
      .select("metadata")
      .eq("id", id)
      .single();
    await alice.client
      .from("items")
      .update({
        title: "Grandma's lemon tart",
        metadata: { ...(current!.metadata as object), details: edited },
        locked_fields: ["title", "details"],
        rating: 5,
        status: "completed",
        completed_on: "2026-12-01",
      })
      .eq("id", id);

    // Reprocessing with different AI output changes none of it.
    await processItem(db(alice), alice.id, id, {
      provider: recipeProvider({ servings: "12", ingredients: ["1 kg sugar"] }, "Other title"),
      force: true,
    });
    const after = await alice.client
      .from("items")
      .select("title, metadata, rating, status, completed_on, locked_fields")
      .eq("id", id)
      .single();
    expect(after.data).toMatchObject({
      title: "Grandma's lemon tart",
      rating: 5,
      status: "completed",
      completed_on: "2026-12-01",
    });
    expect((after.data?.metadata as { details: unknown }).details).toEqual(edited);
    expect(after.data?.locked_fields).toEqual(expect.arrayContaining(["title", "details"]));
  });
});
