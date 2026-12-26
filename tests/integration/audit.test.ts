import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminClient,
  anonClient,
  deleteUser,
  fakeAi,
  forgetModeration,
  makePng,
  onboardedUser,
} from "./helpers";

/**
 * Regressions found in the full audit, each against the local database as
 * real users. The app's own actions run here; only the request context is
 * stubbed.
 */

const session = vi.hoisted(() => ({
  user: null as { id: string; client: unknown } | null,
}));
vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {} }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: () => {},
}));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirected to login");
  },
  unstable_rethrow: () => {},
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
  getViewer: async () => session.user && { id: session.user.id, onboarded: true, interests: [] },
}));

const library = await import("@/features/library/actions");
const trackers = await import("@/features/library/tracker-actions");
const organize = await import("@/features/library/organize-actions");
const { processItem } = await import("@/features/enrichment/pipeline");
const profile = await import("@/features/profile/actions");
const discovery = await import("@/features/discovery/actions");
const sharing = await import("@/features/publishing/location-actions");
const images = await import("@/app/api/profile-images/[...path]/route");

type User = Awaited<ReturnType<typeof onboardedUser>>;
let mod: User;
let ana: User;
let bo: User;
let cy: User;
const PNG = () => new Blob([makePng()], { type: "image/png" });

const as = (user: User | null) => {
  session.user = user;
};

beforeAll(async () => {
  [mod, ana, bo, cy] = await Promise.all([
    onboardedUser("audit-mod", "Mo Audit"),
    onboardedUser("audit-ana", "Ana Audit"),
    onboardedUser("audit-bo", "Bo Audit"),
    onboardedUser("audit-cy", "Cy Audit"),
  ]);
  const { error } = await adminClient().from("administrators").insert({ user_id: mod.id });
  if (error) throw error;
});

beforeEach(() => as(ana));

afterAll(async () => {
  const users = [mod, ana, bo, cy].filter(Boolean);
  // First: once they're deleted, their reports no longer say whose they were.
  await forgetModeration(users.map((user) => user.id));
  for (const user of users) {
    const { data } = await adminClient().storage.from("profile-images").list(user.id);
    if (data?.length) {
      await adminClient()
        .storage.from("profile-images")
        .remove(data.map((file) => `${user.id}/${file.name}`));
    }
    await deleteUser(user.id);
  }
});

async function addItem(values: Record<string, unknown> = {}, user = ana) {
  const { data, error } = await user.client
    .from("items")
    .insert({ type: "book", title: "The Dispossessed", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function getItem(id: string, user = ana) {
  const { data, error } = await user.client.from("items").select("*").eq("id", id).single();
  if (error) throw error;
  return data as typeof data & { metadata: Record<string, Record<string, unknown>> };
}

async function publish(user: User, values: Record<string, unknown> = {}) {
  const { data, error } = await user.client
    .from("publications")
    .insert({ type: "place", title: "Café Lumen", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

const moderate = (type: string, id: string, level: string, from: string, user = mod) =>
  user.client.rpc("moderate_target", {
    p_type: type,
    p_id: id,
    p_level: level,
    p_from: from,
    p_reason: "spam",
  });

const form = (values: Record<string, string>, kept: string[] = []) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  for (const key of kept) data.append("kept", key);
  return data;
};

const bookEdit = { title: "The Dispossessed", description: "", notes: "", year: "", genre: "" };
const bookFields = { ...bookEdit, author: "", publisher: "", pages: "", isbn: "" };

describe("editing a save from several places at once", () => {
  it("doesn't lose any of many simultaneous changes", async () => {
    const id = await addItem({ metadata: { details: { pages: "387" } } });
    const results = await Promise.all([
      trackers.setMediaProgress(id, { season: null, episode: null, page: 40, percent: null }),
      trackers.updateMedia(id, { type: "book", ...bookFields, author: "Ursula K. Le Guin" }, [
        "type",
        "title",
        "description",
        "notes",
        "pages",
        "year",
        "genre",
        "publisher",
        "isbn",
      ]),
      organize.dismissTagSuggestions(id),
      library.updateItem(
        { status: "idle" },
        form({ id, type: "book", title: "The Dispossessed", status: "saved", notes: "From Bo" }, [
          "type",
          "title",
          "description",
          "status",
        ]),
      ),
    ]);
    expect(results.map((r) => ("ok" in r ? r.ok : r.status))).toEqual([
      true,
      true,
      true,
      "success",
    ]);
    const item = await getItem(id);
    expect(item.notes).toBe("From Bo");
    expect(item.status).toBe("in_progress");
    expect(item.metadata).toMatchObject({
      progress: { page: 40 },
      details: { pages: "387", author: "Ursula K. Le Guin" },
      insights: { suggested_tags_dismissed: true },
    });
  });

  it("leaves fields an old form didn't touch as they are now", async () => {
    const id = await addItem({ title: "example.com", metadata: { details: { pages: "1" } } });
    // Meanwhile its page was read.
    await ana.client
      .from("items")
      .update({ title: "The Left Hand of Darkness", metadata: { details: { pages: "304" } } })
      .eq("id", id);
    const result = await library.updateItem(
      { status: "idle" },
      form(
        {
          id,
          type: "book",
          title: "example.com",
          status: "saved",
          notes: "Read this",
          "detail:pages": "1",
        },
        ["type", "title", "description", "status", "detail:pages"],
      ),
    );
    expect(result.status).toBe("success");
    const item = await getItem(id);
    expect(item).toMatchObject({ title: "The Left Hand of Darkness", notes: "Read this" });
    expect(item.metadata.details.pages).toBe("304");
    expect(item.locked_fields).toEqual([]);
  });

  it("clears the finished date and progress when they no longer apply", async () => {
    const id = await addItem({
      status: "completed",
      completed_on: "2026-01-02",
      metadata: { progress: { page: 10 }, details: { author: "Le Guin" } },
    });
    await library.updateItem(
      { status: "idle" },
      form({ id, type: "movie", title: "The Dispossessed", status: "saved" }),
    );
    const item = await getItem(id);
    expect(item).toMatchObject({ type: "movie", status: "saved", completed_on: null });
    expect(item.metadata.progress).toBeUndefined();
    // Still there if the type changes back.
    expect(item.metadata.details.author).toBe("Le Guin");
  });

  it("can't touch someone else's", async () => {
    const id = await addItem();
    as(bo);
    expect((await organize.dismissTagSuggestions(id)).ok).toBe(false);
    expect(
      (await library.updateItem({ status: "idle" }, form({ id, type: "book", title: "x" }))).status,
    ).toBe("error");
    expect((await getItem(id)).title).toBe("The Dispossessed");
  });
});

describe("background processing", () => {
  const slowProvider = (during: () => Promise<void>) =>
    fakeAi(async () => {
      await during();
      return { type: "article", title: "The page's title", overview: "The page's summary" };
    });
  type Db = Parameters<typeof processItem>[0];

  async function addPhoto() {
    const id = await addItem({ type: "image", title: "photo.png" });
    const path = `${ana.id}/${randomUUID()}/photo.png`;
    const upload = await ana.client.storage.from("item-assets").upload(path, PNG(), {
      contentType: "image/png",
    });
    if (upload.error) throw upload.error;
    const { error } = await ana.client.from("item_assets").insert({
      item_id: id,
      kind: "image",
      storage_path: path,
      mime_type: "image/png",
      byte_size: makePng().length,
    });
    if (error) throw error;
    await ana.client.from("items").update({ enrichment_status: "pending" }).eq("id", id);
    return { id, path };
  }

  it("never overwrites what the person did while it ran", async () => {
    const { id, path } = await addPhoto();
    const outcome = await processItem(ana.client as unknown as Db, ana.id, id, {
      provider: slowProvider(async () => {
        const { metadata } = await getItem(id);
        const { error } = await ana.client
          .from("items")
          .update({
            title: "My photo",
            metadata: {
              ...(metadata as object),
              details: { mine: "yes" },
              progress: { page: 3 },
            } as never,
            locked_fields: ["title"],
          })
          .eq("id", id);
        if (error) throw error;
      }),
    });
    expect(outcome).not.toBeNull();
    const item = await getItem(id);
    expect(item.title).toBe("My photo");
    expect(item.metadata.progress).toEqual({ page: 3 });
    expect(item.metadata.insights.summary).toBe("The page's summary");
    expect(item.enrichment_status).toBe("ready");
    await ana.client.storage.from("item-assets").remove([path]);
  });

  it("drops a result that arrives after another attempt took over", async () => {
    const { id, path } = await addPhoto();
    await processItem(ana.client as unknown as Db, ana.id, id, {
      provider: slowProvider(async () => {
        await ana.client.from("items").update({ enrichment_attempts: 7 }).eq("id", id);
      }),
    });
    const item = await getItem(id);
    expect(item.enrichment_status).toBe("processing");
    expect(item.metadata.insights).toBeUndefined();
    await ana.client.storage.from("item-assets").remove([path]);
  });
});

describe("Trash", () => {
  async function withFile() {
    const id = await addItem({ type: "image", title: "Kept" });
    const path = `${ana.id}/${randomUUID()}/file.png`;
    await ana.client.storage.from("item-assets").upload(path, PNG(), { contentType: "image/png" });
    await ana.client.from("item_assets").insert({
      item_id: id,
      kind: "image",
      storage_path: path,
      mime_type: "image/png",
      byte_size: makePng().length,
    });
    return { id, path };
  }
  const exists = async (path: string) =>
    !(await ana.client.storage.from("item-assets").download(path)).error;

  it("never deletes an item that isn't in Trash, or its files", async () => {
    const { id, path } = await withFile();
    expect((await library.deleteForever(id)).ok).toBe(false);
    expect(await exists(path)).toBe(true);
    await getItem(id);

    await ana.client.from("items").update({ deleted_at: new Date().toISOString() }).eq("id", id);
    expect((await library.deleteForever(id)).ok).toBe(true);
    expect(await exists(path)).toBe(false);
  });

  it("empties everything in it, in batches, and nothing else", async () => {
    const { id: kept, path } = await withFile();
    const deleted_at = new Date(Date.now() - 1000).toISOString();
    const { error } = await ana.client
      .from("items")
      .insert(
        Array.from({ length: 230 }, (_, n) => ({ type: "note", title: `Old ${n}`, deleted_at })),
      );
    expect(error).toBeNull();
    expect((await library.emptyTrash()).ok).toBe(true);
    const { count } = await ana.client
      .from("items")
      .select("id", { count: "exact", head: true })
      .not("deleted_at", "is", null);
    expect(count).toBe(0);
    await getItem(kept);
    expect(await exists(path)).toBe(true);
    await ana.client.storage.from("item-assets").remove([path]);
  });
});

describe("tags", () => {
  it("are all added even when some are being created elsewhere", async () => {
    const [one, two] = await Promise.all([addItem(), addItem()]);
    const word = randomUUID().slice(0, 6);
    const [first, second] = await Promise.all([
      organize.addTagsToItem(one, [`${word} a`, `${word} b`, `${word} c`]),
      organize.addTagsToItem(two, [`${word} b`, `${word} d`]),
    ]);
    expect([first.ok, second.ok]).toEqual([true, true]);
    const { data } = await ana.client.from("item_tags").select("item_id").in("item_id", [one, two]);
    expect(data?.filter((row) => row.item_id === one)).toHaveLength(3);
    expect(data?.filter((row) => row.item_id === two)).toHaveLength(2);
  });
});

describe("smart collection dates", () => {
  it("have to exist, straight at the database too", async () => {
    const insert = (savedAfter: string) =>
      ana.client
        .from("collections")
        .insert({ name: `Dates ${savedAfter}`, kind: "smart", rules: { savedAfter } });
    expect((await insert("2026-13-45")).error?.code).toBe("23514");
    expect((await insert("2026-02-28")).error).toBeNull();
  });
});

describe("likes", () => {
  const likes = async (id: string) => {
    const { data } = await anonClient()
      .from("public_recommendations")
      .select("like_count")
      .eq("id", id)
      .single();
    return Number(data?.like_count);
  };

  it("don't count from blocked or suspended people, and come back afterwards", async () => {
    const rec = await publish(ana);
    for (const user of [bo, cy]) {
      const { error } = await user.client
        .from("recommendation_likes")
        .insert({ publication_id: rec });
      expect(error).toBeNull();
    }
    expect(await likes(rec)).toBe(2);

    expect((await moderate("profile", cy.id, "suspended", "active")).error).toBeNull();
    expect(await likes(rec)).toBe(1);
    expect((await moderate("profile", cy.id, "none", "suspended")).error).toBeNull();
    expect(await likes(rec)).toBe(2);

    const block = await ana.client.rpc("set_user_blocked", {
      p_username: bo.username,
      p_blocked: true,
    });
    expect(block.error).toBeNull();
    expect(await likes(rec)).toBe(1);
    // The same for everyone, so a total never gives a block away.
    const seen = await bo.client.from("recommendation_likes").select("publication_id");
    expect(seen.data?.length).toBe(1);
  });
});

describe("restored recommendations", () => {
  it("go back to their place on the Taste Board", async () => {
    const ids = [await publish(cy), await publish(cy), await publish(cy)];
    const { error } = await cy.client.rpc("set_taste_board", { p_ids: ids });
    expect(error).toBeNull();
    const board = async () => {
      const { data } = await cy.client
        .from("publications")
        .select("id")
        .not("featured_position", "is", null)
        .order("featured_position");
      return data?.map((row) => row.id);
    };
    expect(await board()).toEqual(ids);
    expect((await moderate("recommendation", ids[1], "removed", "published")).error).toBeNull();
    expect(await board()).toEqual([ids[0], ids[2]]);
    expect((await moderate("recommendation", ids[1], "none", "removed")).error).toBeNull();
    expect(await board()).toEqual(ids);
  });
});

describe("administrators' own reports", () => {
  it("are someone else's to look at and decide", async () => {
    const rec = await publish(cy, { title: "Reported by a moderator" });
    const { error } = await mod.client.rpc("submit_report", {
      p_type: "recommendation",
      p_id: rec,
      p_reason: "spam",
    });
    expect(error).toBeNull();
    const queue = await mod.client.rpc("moderation_queue", {
      p_status: "all",
      p_type: "recommendation",
      p_sort: "newest",
      p_limit: 100,
    });
    expect(queue.data?.some((row) => row.target_id === rec)).toBe(false);
    const { data: own } = await adminClient().from("reports").select("id").eq("target_id", rec);
    const id = own?.[0]?.id;
    if (id) {
      const detail = await mod.client.rpc("moderation_report", { p_id: id });
      expect(detail.data ?? null).toBeNull();
    }
    expect((await moderate("recommendation", rec, "removed", "published")).error?.code).toBe(
      "42501",
    );
    // Nor about the person behind it, while that report is open.
    expect((await moderate("profile", cy.id, "suspended", "active")).error?.code).toBe("42501");
    const { data } = await cy.client.from("publications").select("status").eq("id", rec).single();
    expect(data?.status).toBe("published");
    await adminClient().from("reports").delete().eq("target_id", rec);
  });
});

describe("limited accounts", () => {
  const bucket = "profile-images";
  let avatar: string;
  let place: string;

  beforeAll(async () => {
    avatar = `${cy.id}/avatar-${Date.now()}.png`;
    const upload = await cy.client.storage
      .from(bucket)
      .upload(avatar, PNG(), { contentType: "image/png" });
    if (upload.error) throw upload.error;
    place = await publish(cy);
    as(cy);
    const result = await profile.setProfileImage("avatar", avatar);
    if (!result.ok) throw new Error(result.error);
    await cy.client.from("profiles").update({ bio: "Hello" }).eq("id", cy.id);
    const { error } = await moderate("profile", cy.id, "restricted", "active");
    if (error) throw error;
  });
  beforeEach(() => as(cy));
  afterAll(async () => {
    const { error } = await moderate("profile", cy.id, "none", "suspended");
    if (error) throw error;
  });

  const image = async (path: string) => {
    const [folder, file] = path.split("/");
    return images.GET(new NextRequest(`http://localhost:3001/api/profile-images/${path}`), {
      params: Promise.resolve({ path: [folder, file] }),
    });
  };

  it("can take things off their profile, not add or change them", async () => {
    const change = (values: Record<string, unknown>) =>
      cy.client
        .from("profiles")
        .update(values as never)
        .eq("id", cy.id);
    for (const values of [
      { bio: "Buy now" },
      { display_name: "Official Support" },
      { username: "official_support" },
      { website: "https://example.com" },
      { social_links: ["https://example.com/spam"] },
      { cover_path: `${cy.id}/cover-1.png` },
    ]) {
      expect((await change(values)).error, JSON.stringify(values)).toMatchObject({
        code: "23514",
        hint: "restricted",
      });
    }
    expect((await change({ interests: ["food"] })).error).toBeNull();
    expect((await change({ bio: null })).error).toBeNull();

    const saved = await profile.updateProfile(
      { status: "idle" },
      form({ username: cy.username, displayName: "New name", bio: "" }),
    );
    expect(saved).toMatchObject({ status: "error" });
    expect((saved as { message: string }).message).toContain("Settings");
  });

  it("can't add pictures or share a location", async () => {
    const upload = await cy.client.storage
      .from(bucket)
      .upload(`${cy.id}/cover-${Date.now()}.png`, PNG(), { contentType: "image/png" });
    expect(upload.error).not.toBeNull();
    const shared = await sharing.shareLocation(place, { lat: 10.5, lng: 20.5 });
    expect(shared.ok).toBe(false);
    const { count } = await adminClient()
      .from("publication_locations")
      .select("publication_id", { count: "exact", head: true })
      .eq("publication_id", place);
    expect(count ?? 0).toBe(0);
  });

  it("keep their picture while restricted; suspended, only they can open it", async () => {
    as(null);
    const visible = await image(avatar);
    expect(visible.status).toBe(200);
    expect(visible.headers.get("content-type")).toBe("image/png");
    expect((await image(`${cy.id}/other.png`)).status).toBe(404);

    expect((await moderate("profile", cy.id, "suspended", "restricted")).error).toBeNull();
    expect((await image(avatar)).status).toBe(404);
    expect((await anonClient().storage.from(bucket).download(avatar)).error).not.toBeNull();
    expect((await bo.client.storage.from(bucket).download(avatar)).error).not.toBeNull();
    as(cy);
    const own = await image(avatar);
    expect(own.status).toBe(200);
    expect(own.headers.get("cache-control")).toContain("no-store");
  });
});

describe("lists that change while they're read", () => {
  it("don't step over a recommendation when one above is taken down", async () => {
    as(null);
    const word = `aud${randomUUID().slice(0, 6)}`;
    const ids: string[] = [];
    for (let n = 0; n < 30; n++) ids.push(await publish(ana, { title: `${word} ${n}` }));
    const filters = { query: word, types: [], topics: [], interest: null };
    const asOf = new Date(Date.now() + 1000).toISOString();
    const first = await discovery.loadDiscovery("recent", filters, { offset: 0, asOf });
    if (!first.ok) throw new Error(first.error);
    const shown = first.recommendations.map((rec) => rec.id);
    await ana.client.from("publications").update({ status: "unpublished" }).eq("id", shown[2]);
    const second = await discovery.loadDiscovery("recent", filters, {
      offset: first.nextOffset,
      asOf,
    });
    if (!second.ok) throw new Error(second.error);
    const all = new Set([...shown, ...second.recommendations.map((rec) => rec.id)]);
    expect(all.size).toBe(30);
  });
});

describe("adding a place by hand", () => {
  const blank = {
    title: "",
    description: "",
    notes: "",
    place_category: "",
    address: "",
    city: "",
    region: "",
    latitude: "",
    longitude: "",
    website: "",
    phone: "",
    hours: "",
  };

  it("saves it privately, with the location the person chose", async () => {
    const result = await trackers.createPlace({
      ...blank,
      title: "  Café Lumen ",
      city: "Lisbon",
      latitude: "38.71",
      longitude: "-9.14",
    });
    if (!result.ok) throw new Error(result.error);
    const item = await getItem(result.id);
    expect(item).toMatchObject({ type: "place", title: "Café Lumen", user_id: ana.id });
    expect(item.metadata.details).toEqual({
      city: "Lisbon",
      latitude: "38.71",
      longitude: "-9.14",
    });
    expect(item.locked_fields).toEqual(["type", "details"]);
    // Nothing to read, so it never looks like it is still loading.
    expect(item.enrichment_status).toBe("skipped");
    const { data } = await bo.client.from("items").select("id").eq("id", result.id);
    expect(data).toEqual([]);
  });

  it("leads to a place found again instead of saving it twice", async () => {
    const found = { osm: null, website: null };
    const place = { ...blank, title: "Lumen Bar", latitude: "38.71", longitude: "-9.14" };
    const first = await trackers.createPlace(place, found);
    const again = await trackers.createPlace({ ...place, latitude: "38.7101" }, found);
    const elsewhere = await trackers.createPlace({ ...place, latitude: "38.75" }, found);
    if (!first.ok || !again.ok || !elsewhere.ok) throw new Error("not saved");
    // Nothing new was said about it, so there was nothing to add to it either.
    expect(again).toEqual({ ok: true, id: first.id, existing: true, updated: false });
    expect(elsewhere.existing).toBe(false);
    expect(elsewhere.id).not.toBe(first.id);
  });

  it("needs only a name, and refuses half a location", async () => {
    expect((await trackers.createPlace({ ...blank, title: "Somewhere" })).ok).toBe(true);
    const unnamed = await trackers.createPlace(blank);
    expect(unnamed.ok ? null : unnamed.fieldErrors?.title).toBeTruthy();
    const half = await trackers.createPlace({ ...blank, title: "Half", latitude: "38.71" });
    expect(half.ok ? null : half.fieldErrors?.longitude).toBeTruthy();
  });
});
