import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adminClient, anonClient, deleteUser, makePng, onboardedUser } from "./helpers";

/**
 * Saving something found by searching, against the local database as real
 * users. The outside sources are stubbed: no test asks them anything.
 */

const session = vi.hoisted(() => ({
  user: null as { id: string; client: unknown } | null,
}));
const source = vi.hoisted(() => ({ down: false, asked: [] as string[], pictureMs: 0 }));
/** What's left for after the answer has been sent. */
const later = vi.hoisted(() => [] as (() => Promise<unknown>)[]);
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (work: () => Promise<unknown>) => void later.push(work),
}));
vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirected to login");
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => session.user?.client ?? anonClient(),
}));
vi.mock("@/features/profile/data", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/server/open-data", async (original) => ({
  ...(await original<typeof import("@/lib/server/open-data")>()),
  getJson: async (url: string) => {
    source.asked.push(url);
    if (source.down) throw new Error("HTTP 503");
    return {
      id: 169,
      url: "https://www.tvmaze.com/shows/169/breaking-bad",
      name: "Breaking Bad",
      premiered: "2008-01-20",
      genres: ["Drama", "Crime"],
      summary: "<p><b>Breaking Bad</b> follows Walter White.</p>",
      image: { original: "https://static.tvmaze.com/poster.png" },
      network: { name: "AMC" },
      webChannel: null,
      _embedded: {
        cast: [{ person: { name: "Bryan Cranston" } }],
        crew: [{ type: "Creator", person: { name: "Vince Gilligan" } }],
        seasons: [
          { number: 1, premiereDate: "2008-01-20" },
          { number: 2, premiereDate: "2999-01-01" },
        ],
      },
    };
  },
}));
vi.mock("@/features/enrichment/net/safe-fetch", async (original) => ({
  ...(await original<typeof import("@/features/enrichment/net/safe-fetch")>()),
  safeFetch: async () => {
    if (source.pictureMs) await new Promise((done) => setTimeout(done, source.pictureMs));
    return { body: Buffer.from(makePng()), status: 200 };
  },
}));

const { saveFoundItem } = await import("@/features/lookup/actions");
const { aboutItem } = await import("@/features/lookup/about/keep");
const { ITEM_COLUMNS, toLibraryItem } = await import("@/features/library/types");
const { itemCoverImage } = await import("@/features/publishing/source");

type User = Awaited<ReturnType<typeof onboardedUser>>;
let ana: User;
let bo: User;

beforeAll(async () => {
  [ana, bo] = await Promise.all([
    onboardedUser("lookup-ana", "Ana Lookup"),
    onboardedUser("lookup-bo", "Bo Lookup"),
  ]);
});
beforeEach(() => {
  session.user = ana;
  source.down = false;
  source.pictureMs = 0;
});
afterAll(async () => {
  for (const [table, bucket] of [
    ["item_assets", "item-assets"],
    ["publication_media", "publication-media"],
  ] as const) {
    const { data } = await adminClient()
      .from(table)
      .select("storage_path")
      .in("user_id", [ana.id, bo.id]);
    if (data?.length) {
      await adminClient()
        .storage.from(bucket)
        .remove(data.map((asset) => asset.storage_path));
    }
  }
  await Promise.all([ana, bo].map((user) => deleteUser(user.id)));
});

/** What's kept about something, as far as this person can see it. */
const kept = async (user: User, id: string) => {
  const { data } = await user.client.from("item_notes").select("about").eq("item_id", id);
  return data;
};

const read = async (id: string) => {
  const { data } = await ana.client.from("items").select(ITEM_COLUMNS).eq("id", id).single();
  return { row: data as unknown as Record<string, unknown>, item: toLibraryItem(data as never) };
};

describe("saving something found by searching", () => {
  it("saves its details and cover privately, and only once", async () => {
    const saved = await saveFoundItem("tv_show", "169");
    if (!saved.ok) throw new Error(saved.error);
    const { row, item } = await read(saved.id);
    expect(item).toMatchObject({ type: "tv_show", title: "Breaking Bad", source: "TVmaze" });
    expect(item.metadata.details).toEqual({
      year: "2008",
      genre: "Drama, Crime",
      creator: "Vince Gilligan",
      cast: "Bryan Cranston",
      // A season that hasn't aired yet isn't counted.
      seasons: "1",
    });
    // Never looks as if it were still loading.
    expect(row.enrichment_status).toBe("ready");
    // Saving doesn't wait for the picture: it's shown from where it was found
    // until there's a copy.
    expect(row.thumbnail_url).toBe("https://static.tvmaze.com/poster.png");
    expect(item.files).toEqual([]);
    // Someone else's picture goes nowhere without whose it is.
    const credit = { text: "TVmaze", url: "https://www.tvmaze.com/shows/169/breaking-bad" };
    expect(itemCoverImage(item)?.credit).toEqual(credit);

    await Promise.all(later.splice(0).map((work) => work()));
    const copied = await read(saved.id);
    expect(copied.row.thumbnail_url).toBeNull();
    expect(copied.item.files.map(({ kind }) => kind)).toEqual(["thumbnail"]);
    expect(copied.item.metadata.details).toEqual(item.metadata.details);
    expect(itemCoverImage(copied.item)?.credit).toEqual(credit);
    // Nor for what else is known about it, which its page has from then on.
    expect(await kept(ana, saved.id)).toMatchObject([{ about: { about: { network: "AMC" } } }]);

    expect(await saveFoundItem("tv_show", "169")).toEqual({
      ok: true,
      id: saved.id,
      existing: true,
      updated: false,
    });
    // Nothing of it was made public by being saved.
    const { data: posts } = await ana.client.from("publications").select("id");
    expect(posts).toEqual([]);
    const others = await bo.client.from("items").select("id").eq("id", saved.id);
    expect(others.data).toEqual([]);
  });

  const take = {
    status: "completed" as const,
    completedOn: "2026-12-20",
    rating: 9,
    review: "Say my name.",
    share: true,
  };
  const post = async (id: string) => {
    const { data } = await anonClient()
      .from("public_recommendations")
      .select("title, caption, rating, experience, cover_id, cover_credit")
      .eq("id", id)
      .single();
    return data;
  };
  const shared = {
    title: "Breaking Bad",
    caption: "Say my name.",
    rating: 9,
    experience: "completed",
  };

  it("adds what someone thinks of it to the one they have, and shares it when asked", async () => {
    const saved = await saveFoundItem("tv_show", "169", { read: null, notes: "", take });
    if (!saved.ok) throw new Error(saved.error);
    expect(saved).toMatchObject({ existing: true, updated: true, warning: undefined });
    expect(await post(saved.post!)).toMatchObject({ ...shared, cover_credit: "TVmaze" });
    // A review that's there already is never replaced by surprise.
    const again = { ...take, review: "Something else." };
    expect((await saveFoundItem("tv_show", "169", { read: null, notes: "", take: again })).ok).toBe(
      false,
    );
    expect(await post(saved.post!)).toMatchObject(shared);
  });

  it("shares at once when its picture is slow, which then follows by itself", async () => {
    session.user = bo;
    source.pictureMs = 6000;
    const started = Date.now();
    const saved = await saveFoundItem("tv_show", "169", { read: null, notes: "", take });
    if (!saved.ok) throw new Error(saved.error);
    expect(Date.now() - started).toBeLessThan(6000);
    expect(saved.warning).toMatch(/on its way/);
    expect(await post(saved.post!)).toMatchObject({ ...shared, cover_id: null });
    await Promise.all(later.splice(0).map((work) => work()));
    const complete = await post(saved.post!);
    expect(complete?.cover_id).toBeTruthy();
    expect(complete?.cover_credit).toBe("TVmaze");
  }, 20_000);

  it("refuses anything that isn't a result, without asking for it", async () => {
    source.asked.length = 0;
    expect((await saveFoundItem("tv_show", "169/../../evil")).ok).toBe(false);
    expect((await saveFoundItem("note" as never, "169")).ok).toBe(false);
    expect(source.asked).toEqual([]);
  });

  it("saves nothing when the source doesn't answer, or nobody is signed in", async () => {
    source.down = true;
    expect((await saveFoundItem("tv_show", "170")).ok).toBe(false);
    session.user = null;
    await expect(saveFoundItem("tv_show", "169")).rejects.toThrow("redirected to login");
  });
});

describe("what's publicly known about something saved", () => {
  const show = (id: number) => `https://www.tvmaze.com/shows/${id}/a-show`;
  const add = async (url: string) => {
    const { data, error } = await ana.client
      .from("items")
      .insert({ type: "tv_show", title: "A show", original_url: url, canonical_url: url })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return data.id;
  };
  const about = (id: string, user = ana) => aboutItem(user.client as never, user.id, id);
  const asked = (id: number) => source.asked.filter((url) => url.includes(`/shows/${id}?`)).length;

  it("is asked for once and then kept with it", async () => {
    const id = await add(show(501));
    const known = await about(id);
    expect(known).toMatchObject({
      released: "2008-01-20",
      network: "AMC",
      people: [{ name: "Bryan Cranston", role: null, photo: null }],
      sources: [{ name: "TVmaze" }],
    });
    expect(await kept(ana, id)).toMatchObject([{ about: { about: known } }]);
    source.down = true;
    expect(await about(id)).toEqual(known);
    expect(asked(501)).toBe(1);
  });

  it("is asked for again once it turns out to be another one", async () => {
    const id = await add(show(502));
    await about(id);
    await ana.client
      .from("items")
      .update({ canonical_url: show(503) })
      .eq("id", id);
    await about(id);
    expect([asked(502), asked(503)]).toEqual([1, 1]);
    expect(JSON.stringify(await kept(ana, id))).toContain("/shows/503/");
  });

  it("is left for another time when no source answers", async () => {
    const id = await add(show(504));
    source.down = true;
    await expect(about(id)).rejects.toThrow("HTTP 503");
    expect(await kept(ana, id)).toEqual([]);
  });

  it("is nobody else's: it would tell what someone saved", async () => {
    const id = await add(show(505));
    await about(id);
    expect(await about(id, bo)).toBeNull();
    // Nor by passing the owner's id.
    expect(await aboutItem(bo.client as never, ana.id, id)).toBeNull();
    expect(await kept(bo, id)).toEqual([]);
    const change = { about: { key: "tv_show:x" } };
    const { data } = await bo.client.from("item_notes").update(change).eq("item_id", id).select();
    expect(data ?? []).toEqual([]);
    const other = await add(show(506));
    const planted = await bo.client.from("item_notes").insert({ item_id: other, ...change });
    expect(planted.error).not.toBeNull();
  });

  it("is an object of a sensible size", async () => {
    const id = await add(show(507));
    for (const value of ["text", ["a"], { people: "x".repeat(70_000) }]) {
      const { error } = await ana.client.from("item_notes").insert({ item_id: id, about: value });
      expect(error?.code).toBe("23514");
    }
  });
});
