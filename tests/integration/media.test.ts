import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { processItem } from "@/features/enrichment/pipeline";
import type { ItemDetails } from "@/features/library/details";
import type { ItemType } from "@/features/library/item-types";
import { anonClient, deleteUser, fakeAi, makePng, signedInUser } from "./helpers";

/**
 * Stage 9: film, TV show, book and game tracking against the local database
 * as real users, so Row Level Security applies: the "dropped" status,
 * progress checks, detail filters, the release-year sort, smart-collection
 * genres, privacy, and reprocessing that leaves the person's edits alone.
 * The AI provider is a test double; no request leaves the machine.
 */

type User = Awaited<ReturnType<typeof signedInUser>>;
type Db = Parameters<typeof processItem>[0];

let alice: User;
let bob: User;

const db = (user: User) => user.client as unknown as Db;

beforeAll(async () => {
  alice = await signedInUser("media-alice");
  bob = await signedInUser("media-bob");
});

afterAll(async () => {
  await Promise.all([alice && deleteUser(alice.id), bob && deleteUser(bob.id)]);
});

async function addItem(user: User, values: Record<string, unknown>) {
  const { data, error } = await user.client
    .from("items")
    .insert({ type: "movie", title: "Arrival", ...values })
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

describe("statuses and progress", () => {
  it("accepts dropped and rejects unknown statuses", async () => {
    const id = await addItem(alice, { type: "tv_show", title: "Lost" });
    const dropped = await alice.client
      .from("items")
      .update({ status: "dropped" })
      .eq("id", id)
      .select("status")
      .single();
    expect(dropped.data?.status).toBe("dropped");
    const bad = await alice.client.from("items").update({ status: "abandoned" }).eq("id", id);
    expect(bad.error?.code).toBe("23514");
  });

  it("stores sensible progress and refuses anything else", async () => {
    const id = await addItem(alice, { type: "tv_show", title: "Dark" });
    const ok = await alice.client
      .from("items")
      .update({ metadata: { progress: { season: 2, episode: 5 } } })
      .eq("id", id)
      .select("metadata")
      .single();
    expect((ok.data?.metadata as { progress: unknown }).progress).toEqual({
      season: 2,
      episode: 5,
    });

    for (const progress of [
      { season: 0 },
      { episode: 1.5 },
      { percent: 150 },
      { page: -1 },
      { season: "2" },
      { chapter: 3 },
      [1, 2],
    ]) {
      const bad = await alice.client.from("items").update({ metadata: { progress } }).eq("id", id);
      expect(bad.error?.code, JSON.stringify(progress)).toBe("23514");
    }
  });
});

describe("manual entries", () => {
  it("doesn't queue films, shows, books or games without a link for processing", async () => {
    const { data: manual } = await alice.client
      .from("items")
      .insert({ type: "game", title: "Hades" })
      .select("enrichment_status, is_favorite, user_id")
      .single();
    expect(manual).toMatchObject({ enrichment_status: "skipped", user_id: alice.id });
    const { data: linked } = await alice.client
      .from("items")
      .insert({ type: "movie", title: "Linked", original_url: "https://films.example/arrival" })
      .select("enrichment_status")
      .single();
    expect(linked?.enrichment_status).toBe("pending");
  });
});

describe("filters and sorting", () => {
  let dune: string;
  let arrival: string;
  let oldie: string;
  let dispossessed: string;
  let wilds: string;

  beforeAll(async () => {
    dune = await addItem(alice, {
      title: "Dune: Part Two",
      rating: 5,
      metadata: { details: { genre: "Science Fiction, Adventure", year: "2024" } },
    });
    arrival = await addItem(alice, {
      title: "Arrival (filter test)",
      rating: 3,
      status: "completed",
      metadata: { details: { genre: "Drama, Sci-Fi", year: "2016" } },
    });
    oldie = await addItem(alice, {
      title: "Metropolis",
      metadata: { details: { genre: "Drama", year: "c. 1927" } },
    });
    dispossessed = await addItem(alice, {
      type: "book",
      title: "The Dispossessed",
      status: "in_progress",
      metadata: { details: { author: "Ursula K. Le Guin", genre: "Science fiction" } },
    });
    wilds = await addItem(alice, {
      type: "game",
      title: "Outer Wilds",
      metadata: { details: { platform: "PC, PlayStation 4", genre: "Adventure" } },
    });
  });

  it("filters by genre, author and platform, case-insensitively", async () => {
    const movies = await search(alice, {
      p_types: ["movie"],
      p_facets: [{ key: "genre", value: "DRAMA" }],
    });
    expect(movies).toEqual(expect.arrayContaining([arrival, oldie]));
    expect(movies).not.toContain(dune);

    expect(
      await search(alice, { p_types: ["book"], p_facets: [{ key: "author", value: "le guin" }] }),
    ).toEqual([dispossessed]);
    expect(
      await search(alice, {
        p_types: ["game"],
        p_facets: [{ key: "platform", value: "playstation" }],
      }),
    ).toEqual([wilds]);
    // Every condition must match; unknown keys match nothing.
    expect(
      await search(alice, {
        p_types: ["movie"],
        p_facets: [
          { key: "genre", value: "drama" },
          { key: "genre", value: "sci-fi" },
        ],
      }),
    ).toEqual([arrival]);
    expect(
      await search(alice, { p_types: ["movie"], p_facets: [{ key: "title", value: "dune" }] }),
    ).toEqual([]);
  });

  it("filters by minimum rating and status, and sorts by release year", async () => {
    expect(await search(alice, { p_types: ["movie"], p_min_rating: 4 })).toEqual([dune]);
    expect(await search(alice, { p_types: ["book"], p_statuses: ["in_progress"] })).toEqual([
      dispossessed,
    ]);
    const byYear = await search(alice, { p_types: ["movie"], p_sort: "year" });
    expect(byYear.filter((id) => [dune, arrival, oldie].includes(id))).toEqual([
      dune,
      arrival,
      oldie,
    ]);
  });

  it("keeps smart-collection genres and statuses valid", async () => {
    const ok = await alice.client
      .from("collections")
      .insert({
        name: "Abandoned sci-fi",
        kind: "smart",
        rules: { statuses: ["dropped"], genre: "sci-fi" },
      })
      .select("id")
      .single();
    expect(ok.error).toBeNull();
    for (const rules of [
      { genre: "" },
      { genre: "x".repeat(61) },
      { genre: 3 },
      { statuses: ["gone"] },
    ]) {
      const bad = await alice.client
        .from("collections")
        .insert({ name: `Bad ${randomUUID().slice(0, 6)}`, kind: "smart", rules });
      expect(bad.error, JSON.stringify(rules)).not.toBeNull();
    }
  });

  it("never shows one person's films, books or games to another", async () => {
    expect(await search(bob, { p_types: ["movie", "book", "game"] })).toEqual([]);
    expect(await search(bob, { p_facets: [{ key: "genre", value: "drama" }] })).toEqual([]);
    const read = await bob.client.from("items").select("id").in("id", [dune, dispossessed, wilds]);
    expect(read.data).toEqual([]);
    const write = await bob.client
      .from("items")
      .update({ rating: 1, status: "dropped", metadata: { progress: { page: 1 } } })
      .eq("id", dispossessed)
      .select("id");
    expect(write.data ?? []).toEqual([]);
    const anon = await anonClient().rpc("search_library", { p_types: ["movie"] });
    expect(anon.data ?? []).toEqual([]);
    const { data: still } = await alice.client
      .from("items")
      .select("rating, status, metadata")
      .eq("id", dispossessed)
      .single();
    expect(still).toMatchObject({ rating: null, status: "in_progress" });
    expect((still?.metadata as { progress?: unknown }).progress).toBeUndefined();
  });
});

const mediaProvider = (type: ItemType, details: ItemDetails, title: string) =>
  fakeAi({ type, confidence: 0.95, title, details });

describe("reprocessing", () => {
  it("never overwrites edited details, type, progress, rating or status", async () => {
    const path = `${alice.id}/${randomUUID()}/original.png`;
    const upload = await alice.client.storage
      .from("item-assets")
      .upload(path, new Blob([new Uint8Array(makePng())], { type: "image/png" }));
    expect(upload.error).toBeNull();
    const id = await addItem(alice, { type: "image", title: "book-cover.png", source: "Upload" });
    await alice.client
      .from("item_assets")
      .insert({ item_id: id, kind: "image", storage_path: path, mime_type: "image/png" });

    // The person reclassifies the screenshot as a book, fills in details,
    // tracks pages and rates it (as the book page does).
    const edited = { author: "Ursula K. Le Guin", pages: "387", year: "1974" };
    await alice.client
      .from("items")
      .update({
        type: "book",
        title: "The Dispossessed",
        metadata: { details: edited, progress: { page: 120 } },
        locked_fields: ["type", "title", "details"],
        status: "in_progress",
        rating: 4,
      })
      .eq("id", id);

    await processItem(db(alice), alice.id, id, {
      provider: mediaProvider("movie", { director: "Someone", year: "2001" }, "Other title"),
      force: true,
    });
    const after = await alice.client
      .from("items")
      .select("type, title, metadata, status, rating")
      .eq("id", id)
      .single();
    expect(after.data).toMatchObject({
      type: "book",
      title: "The Dispossessed",
      status: "in_progress",
      rating: 4,
    });
    const metadata = after.data?.metadata as { details: unknown; progress: unknown };
    expect(metadata.details).toEqual(edited);
    expect(metadata.progress).toEqual({ page: 120 });
  });
});
