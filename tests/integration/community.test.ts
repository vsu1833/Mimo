import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adminClient, anonClient, deleteUser, makePng, onboardedUser } from "./helpers";

/**
 * Community, against the local database as real people: who gets to read what,
 * and what somebody takes with them from a post. Nothing outside is asked.
 */

type User = Awaited<ReturnType<typeof onboardedUser>>;

const session = vi.hoisted(() => ({
  user: null as { id: string; username: string; client: unknown } | null,
}));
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
vi.mock("@/features/profile/data", () => ({
  getSessionUser: async () => session.user,
  getViewer: async () => session.user,
}));

const { keepFromPost, loadPosts } = await import("@/features/community/actions");
const { listDiscover, listFollowing, listPostsAbout } = await import("@/features/community/data");

const tag = randomUUID().slice(0, 8);
const FILM = `Zeta ${tag}`;
let ada: User;
let ben: User;
let eva: User;
/** Knows nobody and has nothing. */
let zoe: User;

const as = (user: User | null) => {
  session.user = user && { id: user.id, username: user.username, client: user.client };
};

interface Shared {
  type?: string;
  title?: string;
  details?: Record<string, string>;
  caption?: string | null;
  rating?: number | null;
  status?: "published" | "unpublished";
  source_url?: string | null;
  description?: string | null;
}

async function share(user: User, values: Shared = {}) {
  const { data, error } = await user.client
    .from("publications")
    .insert({
      type: "movie",
      title: FILM,
      caption: "Worth every minute of it.",
      rating: 9,
      status: "published",
      ...values,
      details: values.details ?? { year: "2014" },
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function own(user: User, values: Record<string, unknown> = {}) {
  const { data, error } = await user.client
    .from("items")
    .insert({ type: "movie", title: FILM, metadata: { details: { year: "2014" } }, ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

const itemOf = async (user: User, id: string) => {
  const { data, error } = await user.client.from("items").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
};

const follow = (user: User, other: User) =>
  user.client.from("follows").insert({ followed_id: other.id }).throwOnError();

beforeAll(async () => {
  ada = await onboardedUser("com-ada", "Ada");
  ben = await onboardedUser("com-ben", "Ben");
  eva = await onboardedUser("com-eva", "Eva");
  zoe = await onboardedUser("com-zoe", "Zoe");
});
beforeEach(() => {
  as(null);
  later.length = 0;
});
afterAll(async () => {
  const people = [ada, ben, eva, zoe].filter(Boolean);
  for (const [table, bucket] of [
    ["item_assets", "item-assets"],
    ["publication_media", "publication-media"],
  ] as const) {
    const { data } = await adminClient()
      .from(table)
      .select("storage_path")
      .in(
        "user_id",
        people.map(({ id }) => id),
      );
    if (data?.length) {
      await adminClient()
        .storage.from(bucket)
        .remove(data.map((asset) => asset.storage_path));
    }
  }
  for (const { id } of people) await deleteUser(id);
});

describe("Discover", () => {
  it("has something to read for someone who follows nobody, and never their own", async () => {
    const theirs = await share(ada, { type: "book", title: `Book ${tag}`, details: {} });
    const mine = await share(zoe, { type: "book", title: `Mine ${tag}`, details: {} });
    as(zoe);
    const ids: string[] = [];
    let next: string | null = null;
    do {
      const page = await listDiscover("book", next);
      ids.push(...page.posts.map(({ id }) => id));
      next = page.next;
    } while (next);
    expect(ids).toContain(theirs);
    expect(ids).not.toContain(mine);
    // Page by page, nothing comes twice.
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("is for people with an account", async () => {
    expect((await listDiscover()).posts).toEqual([]);
    expect(await loadPosts({ list: "following" }, null)).toMatchObject({ ok: true, posts: [] });
  });

  it("leaves out what was taken back", async () => {
    const id = await share(ada, { type: "game", title: `Game ${tag}`, details: {} });
    as(zoe);
    const has = async () => (await listDiscover("game")).posts.some((post) => post.id === id);
    expect(await has()).toBe(true);
    await ada.client.from("publications").update({ status: "unpublished" }).eq("id", id);
    expect(await has()).toBe(false);
  });
});

describe("Following", () => {
  it("shows only the people someone follows, newest first", async () => {
    const first = await share(ben, { type: "place", title: `One ${tag}`, details: {} });
    const second = await share(ben, { type: "place", title: `Two ${tag}`, details: {} });
    await share(eva, { type: "place", title: `Other ${tag}`, details: {} });
    as(zoe);
    expect((await listFollowing()).posts).toEqual([]);
    await follow(zoe, ben);
    const { posts, authors } = await listFollowing();
    expect(posts.map(({ id }) => id)).toEqual([second, first]);
    expect(authors[ben.username]).toEqual({ id: ben.id, following: true });
  });
});

describe("what others say about something", () => {
  it("is about the same thing, by other people, and shared", async () => {
    const title = `Omega ${tag}`;
    const same = await share(ada, { title });
    await share(ben, { title, details: { year: "1984" } });
    await share(eva, { title, status: "unpublished" });
    await share(zoe, { title });
    const subject = { type: "movie" as const, title, details: { year: "2014" }, url: null };
    as(zoe);
    const { posts, more } = await listPostsAbout(subject, {});
    expect(posts.map(({ id }) => id)).toEqual([same]);
    expect(more).toBe(false);
    // A post's own page doesn't repeat it.
    expect((await listPostsAbout(subject, { except: same })).posts).toEqual([]);
  });

  it("doesn't mix up books by their author", async () => {
    const title = `Sigma ${tag}`;
    const right = await share(ada, { type: "book", title, details: { author: "Ursula One" } });
    await share(ben, { type: "book", title, details: { author: "Somebody Two" } });
    as(zoe);
    const { posts } = await listPostsAbout(
      { type: "book", title, details: { author: "Ursula One" }, url: null },
      {},
    );
    expect(posts.map(({ id }) => id)).toEqual([right]);
  });

  it("leaves out people who blocked each other, either way", async () => {
    const title = `Kappa ${tag}`;
    const id = await share(eva, { title });
    const subject = { type: "movie" as const, title, details: { year: "2014" }, url: null };
    as(ben);
    expect((await listPostsAbout(subject, {})).posts.map((post) => post.id)).toEqual([id]);
    await eva.client
      .rpc("set_user_blocked", { p_username: ben.username, p_blocked: true })
      .throwOnError();
    expect((await listPostsAbout(subject, {})).posts).toEqual([]);
    as(eva);
    const back = await share(ben, { title: `Kappa back ${tag}` });
    const about = { ...subject, title: `Kappa back ${tag}` };
    expect((await listPostsAbout(about, {})).posts).toEqual([]);
    as(zoe);
    expect((await listPostsAbout(about, {})).posts.map((post) => post.id)).toEqual([back]);
  });
});

describe("own_copies", () => {
  it("finds the reader's own item, and nobody else's", async () => {
    const title = `Lambda ${tag}`;
    const post = await share(ada, { title });
    const mine = await own(ben, { title, status: "completed", review: "private words" });
    const asked = { p_ids: [post] };
    const { data: forBen } = await ben.client.rpc("own_copies", asked);
    expect(forBen).toMatchObject([
      { publication_id: post, item_id: mine, item_type: "movie", item_status: "completed" },
    ]);
    // Neither the author nor anyone else learns who has it.
    for (const user of [ada, zoe]) {
      const { data } = await user.client.rpc("own_copies", asked);
      expect(data).toEqual([]);
    }
    const visitor = await anonClient().rpc("own_copies", asked);
    expect(visitor.error?.code).toBe("42501");
  });

  it("knows a quote by its words, not by what it's called", async () => {
    const quote = (title: string, description: string) =>
      share(ada, { type: "quote", title, description, details: {}, rating: null });
    const same = await quote("On attention", `Attention is generosity ${tag}.`);
    const other = await quote("On generosity", `Generosity is attention ${tag}.`);
    const mine = await own(ben, {
      type: "quote",
      origin: "written",
      title: "On generosity",
      description: `“attention is  generosity ${tag}”`,
    });
    const { data } = await ben.client.rpc("own_copies", { p_ids: [same, other] });
    expect(data).toMatchObject([{ publication_id: same, item_id: mine, item_type: "quote" }]);
  });

  it("tells films with one title apart by their year", async () => {
    const title = `Mu ${tag}`;
    const post = await share(ada, { title, details: { year: "2021" } });
    await own(ben, { title, metadata: { details: { year: "1984" } } });
    expect((await ben.client.rpc("own_copies", { p_ids: [post] })).data).toEqual([]);
  });
});

describe("keeping something from a post", () => {
  it("takes the film along, but not what its author thinks of it", async () => {
    const title = `Nu ${tag}`;
    const post = await share(ada, {
      title,
      details: { year: "2014", director: "Someone Famous" },
      caption: "I cried twice.",
      rating: 10,
    });
    as(ben);
    const kept = await keepFromPost(post);
    if (!kept.ok) throw new Error(kept.error);
    expect(kept).toMatchObject({ existing: false, copy: { type: "movie", status: "saved" } });
    const item = await itemOf(ben, kept.copy.id);
    expect(item).toMatchObject({
      title,
      origin: "library",
      status: "saved",
      review: null,
      rating: null,
      notes: null,
      completed_on: null,
    });
    expect(item.metadata).toMatchObject({ details: { year: "2014", director: "Someone Famous" } });
    expect(JSON.stringify(item)).not.toContain("cried");
    // Theirs alone: the author isn't told and can't see it.
    const { data } = await ada.client.from("items").select("id").eq("id", item.id);
    expect(data).toEqual([]);
    // Asking again leads to the same one.
    expect(await keepFromPost(post)).toMatchObject({
      ok: true,
      existing: true,
      copy: { id: kept.copy.id },
    });
  });

  it("copies a poster that comes with a credit, never the author's own photo", async () => {
    const png = makePng();
    const withPicture = async (title: string, credit: string | null) => {
      const post = await share(ada, { title });
      const storage_path = `${ada.id}/${post}/${randomUUID()}.png`;
      const { error: uploadError } = await ada.client.storage
        .from("publication-media")
        .upload(storage_path, png, { contentType: "image/png" });
      if (uploadError) throw uploadError;
      await ada.client
        .from("publication_media")
        .insert({
          publication_id: post,
          storage_path,
          mime_type: "image/png",
          byte_size: png.length,
          width: 40,
          height: 40,
          credit,
          credit_url: credit && "https://en.wikipedia.org/wiki/Film",
        })
        .throwOnError();
      as(ben);
      const kept = await keepFromPost(post);
      if (!kept.ok) throw new Error(kept.error);
      const { data } = await ben.client
        .from("item_assets")
        .select("kind, storage_path")
        .eq("item_id", kept.copy.id);
      return { files: data ?? [], item: await itemOf(ben, kept.copy.id) };
    };
    const poster = await withPicture(`Xi ${tag}`, "Wikipedia");
    expect(poster.files.map(({ kind }) => kind)).toEqual(["thumbnail"]);
    // Their own copy, in their own folder.
    expect(poster.files[0].storage_path.startsWith(`${ben.id}/`)).toBe(true);
    expect(poster.item.metadata).toMatchObject({ thumbnail: { credit: "Wikipedia" } });

    const photo = await withPicture(`Omicron ${tag}`, null);
    expect(photo.files).toEqual([]);
    expect(JSON.stringify(photo.item.metadata)).not.toContain("thumbnail");
    // The public one is looked up afterwards instead.
    expect(photo.item.enrichment_status).toBe("pending");
  });

  it("saves a link once, however it was found", async () => {
    const url = `https://example.com/${tag}/a-good-read`;
    const post = await share(ada, {
      type: "article",
      title: "A good read",
      details: {},
      source_url: url,
    });
    as(ben);
    const first = await keepFromPost(post);
    if (!first.ok) throw new Error(first.error);
    const item = await itemOf(ben, first.copy.id);
    expect(item).toMatchObject({ type: "article", origin: "link", original_url: url });
    expect(await keepFromPost(post)).toMatchObject({ existing: true, copy: { id: item.id } });
  });

  it("keeps who said a quote", async () => {
    const post = await share(ada, {
      type: "quote",
      title: "On attention",
      description: `Attention is generosity (${tag}).`,
      details: { attribution: "Simone Weil" },
      rating: null,
    });
    as(ben);
    const kept = await keepFromPost(post);
    if (!kept.ok) throw new Error(kept.error);
    expect(await itemOf(ben, kept.copy.id)).toMatchObject({
      type: "quote",
      origin: "written",
      description: `Attention is generosity (${tag}).`,
      metadata: { attribution: "Simone Weil" },
    });
    // It's theirs now: asking again leads to the same one.
    expect(await keepFromPost(post)).toMatchObject({
      existing: true,
      copy: { id: kept.copy.id },
    });
  });

  it("isn't possible for one's own, a taken-back or a made-up post, or signed out", async () => {
    const post = await share(ada, { title: `Pi ${tag}` });
    as(ada);
    expect(await keepFromPost(post)).toMatchObject({ ok: false });
    await ada.client.from("publications").update({ status: "unpublished" }).eq("id", post);
    as(ben);
    expect(await keepFromPost(post)).toMatchObject({ ok: false });
    expect(await keepFromPost(randomUUID())).toMatchObject({ ok: false });
    expect(await keepFromPost("not-an-id")).toMatchObject({ ok: false });
    as(null);
    await expect(keepFromPost(post)).rejects.toThrow("redirected");
  });
});
