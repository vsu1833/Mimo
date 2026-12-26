import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { anonClient, deleteUser, makePng, onboardedUser } from "./helpers";

/**
 * Private saves in a public collection. Others see one there only once its
 * owner has said so: there and nowhere else, without what its owner thinks of
 * it, and only for as long as it's there. The app's own actions run here
 * against the local database as real people (only the request around them is
 * stubbed).
 */

type User = Awaited<ReturnType<typeof onboardedUser>>;

const session = vi.hoisted(() => ({
  user: null as { id: string; username: string; client: unknown } | null,
  later: [] as (() => unknown)[],
}));

vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("next/server", () => ({ after: (work: () => unknown) => session.later.push(work) }));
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
  getViewer: async () => session.user,
}));

const { answerShown, chooseShown, loadCollectionShare, pickThing, prepareThings } =
  await import("@/features/guides/share-actions");
const { saveGuide } = await import("@/features/guides/actions");
const guides = await import("@/features/guides/data");
const { draftFrom, toSaveInput } = await import("@/features/guides/draft");
const { startingChoice } = await import("@/features/guides/share");
const { tidyPicks } = await import("@/features/guides/picks");
const { keepFromPost } = await import("@/features/community/actions");
const { getOwnCopies, listDiscover, listPostsAbout } = await import("@/features/community/data");
const { deleteForever, moveToTrash, restoreFromTrash } = await import("@/features/library/actions");
const { getCollection, getItem } = await import("@/features/library/data");
const {
  createCollection,
  deleteCollection,
  moveItemToCollection,
  reorderCollection,
  setCollectionMembership,
  setCollectionVisibility,
  updateCollection,
} = await import("@/features/library/organize-actions");
const { listOwnPublications, getOwnPost } = await import("@/features/publishing/data");
const { setPublicationStatus } = await import("@/features/publishing/actions");
const { shareItem } = await import("@/features/reviews/share");
const { listRecommendationsPage } = await import("@/features/social/data");

let lena: User;
let otto: User;

const tag = randomUUID().slice(0, 8);
const REVIEW = `private-review-${tag}`;
const NOTES = `private-notes-${tag}`;
const COLLECTION = `private-name-${tag}`;
const LINK = `https://projects.example/${tag}`;

const as = (user: User | null) => {
  session.user = user && { id: user.id, username: user.username, client: user.client };
};

/** Runs what was put off until after the answer. */
async function settle() {
  const work = session.later.splice(0);
  for (const each of work) await each();
}

async function add(user: User, values: Record<string, unknown>) {
  const { data, error } = await user.client
    .from("items")
    .insert({ type: "website", title: "x", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function picture(user: User, item: string) {
  const path = `${user.id}/${item}/${randomUUID()}.png`;
  const png = makePng();
  const { error } = await user.client.storage
    .from("item-assets")
    .upload(path, png, { contentType: "image/png" });
  if (error) throw error;
  await user.client
    .from("item_assets")
    .insert({
      item_id: item,
      kind: "thumbnail",
      storage_path: path,
      mime_type: "image/png",
      byte_size: png.length,
      width: 40,
      height: 40,
    })
    .throwOnError();
}

async function collect(
  user: User,
  name: string,
  items: string[],
  visibility: "public" | "private" = "private",
) {
  const { data, error } = await user.client
    .from("collections")
    .insert({ name, visibility })
    .select("id")
    .single();
  if (error) throw error;
  if (items.length) {
    await user.client
      .from("collection_items")
      .insert(items.map((item_id) => ({ collection_id: data.id, item_id })))
      .throwOnError();
  }
  return data.id;
}

/** Everything in a collection and what others see of it, as its owner's window has it. */
async function shareOf(collection: string) {
  const loaded = await loadCollectionShare(collection);
  if (!loaded.ok) throw new Error(loaded.error);
  return loaded.share;
}

/** Makes a collection public, ticks these in the window that opens, and saves that. */
async function share(collection: string, items: string[]) {
  const opened = await setCollectionVisibility(collection, "public");
  if (!opened.ok) throw new Error(opened.error);
  const { revision, slug } = await shareOf(collection);
  const result = await chooseShown({
    collectionId: collection,
    revision,
    itemIds: items,
    entryIds: [],
  });
  if (!result.ok) throw new Error(result.error);
  return { id: collection, slug, seen: result.seen };
}

const rowOf = async (user: User, item: string) => {
  const { data, error } = await user.client
    .from("publications")
    .select("id, status, caption, rating, publication_media(id, storage_path)")
    .eq("item_id", item)
    .maybeSingle();
  if (error) throw error;
  return data;
};

/** The titles on a public page, as this person (or a visitor) sees them. */
async function titles(slug: string, by: User | null) {
  const before = session.user;
  as(by);
  const page = await guides.getPublicGuide(slug);
  session.user = before;
  return page ? page.entries.map((entry) => entry.recommendation.title) : null;
}

/** Whether a picture can be fetched, both ways there are to do that. */
async function pictureSeen(media: { id: string; storage_path: string }, by: User | null) {
  const client = by?.client ?? anonClient();
  const file = await client.rpc("publication_media_file", { p_media_id: media.id });
  const download = await client.storage.from("publication-media").download(media.storage_path);
  const open = Boolean(file.data?.[0]?.is_public);
  expect(Boolean(download.data), "both ways agree").toBe(open);
  return open;
}

const sql = (statement: string) =>
  execFileSync("docker", [
    ...["exec", "supabase_db_keepsake", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1"],
    ...["-qAt", "-c", statement],
  ])
    .toString()
    .trim();

beforeAll(async () => {
  [lena, otto] = await Promise.all([
    onboardedUser("sc-lena", "Lena Lists"),
    onboardedUser("sc-otto", "Otto Reads"),
  ]);
});

beforeEach(() => as(lena));

afterAll(async () => {
  as(null);
  await Promise.all([lena, otto].filter(Boolean).map((user) => deleteUser(user.id)));
});

describe("going public", () => {
  it("shows posts, and asks about the rest without showing any of it", async () => {
    const project = await add(lena, {
      title: `Project ${tag}`,
      original_url: LINK,
      canonical_url: LINK,
      origin: "link",
    });
    const note = await add(lena, { type: "note", title: "Plan", description: "Quit my job" });
    const film = await add(lena, { type: "movie", title: `Film ${tag}`, review: REVIEW });
    await shareItem(lena.client as never, lena.id, film);
    const collection = await collect(lena, COLLECTION, [project, note, film]);
    const { slug } = await shareOf(collection);
    expect(await titles(slug, null)).toBeNull();

    expect(await setCollectionVisibility(collection, "public")).toEqual({ ok: true, decide: true });
    for (const reader of [null, otto]) {
      expect(await titles(slug, reader)).toEqual([`Film ${tag}`]);
    }
    const now = await shareOf(collection);
    expect(now).toMatchObject({ name: COLLECTION, kind: "manual", others: [], hidden: [] });
    const byId = new Map(now.things.map((thing) => [thing.itemId, thing]));
    expect(byId.get(project)).toMatchObject({ own: null, posted: false, shared: false });
    expect(byId.get(note)).toMatchObject({ own: "note", posted: false, shared: false });
    expect(byId.get(film)).toMatchObject({ own: null, posted: true, shared: true });
    // Nothing private is ticked for its owner.
    expect(startingChoice(now)).toEqual([film]);
    // Looking at it changes nothing.
    expect(await rowOf(lena, project)).toBeNull();
    expect(await rowOf(lena, note)).toBeNull();

    // Closing the window without an answer leaves them private, and open to ask about.
    await setCollectionVisibility(collection, "private");
    expect(await setCollectionVisibility(collection, "public")).toEqual({ ok: true, decide: true });
    expect(await titles(slug, null)).toEqual([`Film ${tag}`]);

    // "None of them" is an answer.
    expect(
      await chooseShown({
        collectionId: collection,
        revision: now.revision,
        itemIds: [film],
        entryIds: [],
      }),
    ).toEqual({ ok: true, seen: 1 });
    await setCollectionVisibility(collection, "private");
    expect(await setCollectionVisibility(collection, "public")).toEqual({ ok: true });
    expect(await titles(slug, null)).toEqual([`Film ${tag}`]);

    as(otto);
    expect(await loadCollectionShare(collection)).toMatchObject({ ok: false });
  });

  it("is where a new collection starts, with the question about what's put in it", async () => {
    const item = await add(lena, { title: `First thing ${tag}`, notes: NOTES, rating: 2 });
    const made = await createCollection({
      name: `New ${tag}`,
      description: "",
      kind: "manual",
      visibility: "public",
      itemIds: [item],
    });
    if (!made.ok) throw new Error(made.error);
    expect(made.visibility).toBe("public");
    expect(made.ask).toMatchObject({
      collection: { id: made.id, name: `New ${tag}` },
      things: [{ itemId: item, title: `First thing ${tag}`, own: null }],
    });
    expect(JSON.stringify(made)).not.toContain(NOTES);
    expect(await titles(made.slug, otto)).toEqual([]);
    expect(await prepareThings([item])).toEqual({ ok: true });
    expect(await titles(made.slug, otto)).toEqual([]);
    expect(await answerShown(made.id, [item], [])).toEqual({ ok: true, shown: 1 });
    expect(await titles(made.slug, otto)).toEqual([`First thing ${tag}`]);
    expect(JSON.stringify(await guides.getPublicGuide(made.slug))).not.toContain(NOTES);

    const quiet = await createCollection({
      name: `Quiet ${tag}`,
      description: "",
      kind: "manual",
      visibility: "private",
      itemIds: [item],
    });
    expect(quiet).toMatchObject({ ok: true, visibility: "private" });
    expect(quiet).not.toHaveProperty("ask");
  });

  it("shows nobody what's only being got ready", async () => {
    const item = await add(lena, { title: `Ready ${tag}`, review: REVIEW, rating: 4 });
    await picture(lena, item);
    const collection = await collect(lena, `Getting ready ${tag}`, [item], "public");
    const { slug } = await shareOf(collection);
    expect(await prepareThings([item])).toEqual({ ok: true });
    const row = (await rowOf(lena, item))!;
    expect(row).toMatchObject({ status: "in_collection" });
    expect(row.publication_media).toHaveLength(1);
    for (const reader of [otto, null]) {
      const client = reader?.client ?? anonClient();
      const direct = await client.from("publications").select("id").eq("id", row.id);
      expect(direct.data ?? []).toEqual([]);
      const post = await client.from("public_recommendations").select("id").eq("id", row.id);
      expect(post.data ?? []).toEqual([]);
      expect(await pictureSeen(row.publication_media[0], reader)).toBe(false);
      expect(await titles(slug, reader)).toEqual([]);
    }
    const shown = await otto.client.from("guide_recommendations").select("id").eq("id", row.id);
    expect(shown.data).toEqual([]);

    // Shown in a private collection it's still nobody's to see, until that's opened.
    const closed = await collect(lena, `Closed ${tag}`, [item]);
    const { revision, slug: hidden } = await shareOf(closed);
    const choice = { collectionId: closed, revision, itemIds: [item], entryIds: [] };
    expect(await chooseShown(choice)).toEqual({ ok: true, seen: 1 });
    expect(await titles(hidden, otto)).toBeNull();
    expect(await pictureSeen(row.publication_media[0], otto)).toBe(false);
    // She has decided about everything in it, so there's nothing to ask.
    expect(await setCollectionVisibility(closed, "public")).toEqual({ ok: true });
    expect(await titles(hidden, otto)).toEqual([`Ready ${tag}`]);
    expect(await pictureSeen(row.publication_media[0], otto)).toBe(true);
    await setCollectionVisibility(closed, "private");
    expect(await titles(hidden, otto)).toBeNull();
    expect(await pictureSeen(row.publication_media[0], otto)).toBe(false);
  });
});

describe("a public collection", () => {
  let project: string;
  let film: string;
  let game: string;
  let collection: string;
  let page: { id: string; slug: string };

  beforeAll(async () => {
    as(lena);
    project = await add(lena, {
      title: `Tool ${tag}`,
      original_url: LINK,
      canonical_url: LINK,
      notes: NOTES,
      review: REVIEW,
      rating: 7,
      status: "completed",
    });
    await picture(lena, project);
    film = await add(lena, {
      type: "movie",
      title: `Quiet film ${tag}`,
      review: REVIEW,
      rating: 9,
      status: "completed",
      notes: NOTES,
      metadata: { details: { year: "1999", director: "Somebody" } },
    });
    game = await add(lena, { type: "game", title: `Loud game ${tag}`, review: "Everyone may" });
    const posted = await shareItem(lena.client as never, lena.id, game);
    if (!posted.post) throw new Error(posted.warning);
    collection = await collect(lena, `Useful ${tag}`, [project, film, game]);
    await collect(lena, COLLECTION, [project, film, game]);
    page = await share(collection, [project, film, game]);
  });

  it("can be read by anyone, without what its owner thinks of it", async () => {
    for (const reader of [null, otto]) {
      as(reader);
      const shown = await guides.getPublicGuide(page.slug);
      expect(shown?.entries).toHaveLength(3);
      expect(shown?.count).toBe(3);
      const of = (title: string) =>
        shown!.entries.find((entry) => entry.recommendation.title === `${title} ${tag}`)!
          .recommendation;
      expect(of("Tool")).toMatchObject({
        onlyHere: true,
        caption: null,
        rating: null,
        experience: null,
        sourceUrl: LINK,
        publishedAt: null,
        likes: 0,
      });
      expect(of("Tool").cover).not.toBeNull();
      expect(of("Quiet film")).toMatchObject({
        onlyHere: true,
        caption: null,
        rating: null,
        details: { year: "1999", director: "Somebody" },
      });
      // What's in Community is shown as the post it is.
      expect(of("Loud game").onlyHere).toBeUndefined();
      expect(of("Loud game").caption).toBe("Everyone may");
      const text = JSON.stringify(shown);
      for (const secret of [REVIEW, NOTES, COLLECTION, project, film, lena.id, lena.email]) {
        expect(text.includes(secret), secret).toBe(false);
      }
    }
  });

  it("keeps the review out of every other way to ask", async () => {
    const row = (await rowOf(lena, film))!;
    // The review is kept with it for its owner, which is why this matters.
    expect(row).toMatchObject({ status: "in_collection", caption: REVIEW, rating: 9 });
    for (const client of [otto.client, anonClient()]) {
      const answers = await Promise.all([
        client.from("publications").select("*").eq("id", row.id),
        client.from("public_recommendations").select("*").eq("id", row.id),
        client.from("public_guide_entries").select("*").eq("guide_id", page.id),
        client.from("public_guides").select("*").eq("id", page.id),
        client.from("own_guide_entries").select("*").eq("guide_id", page.id),
      ]);
      const text = JSON.stringify(answers.map(({ data }) => data));
      expect(text).not.toContain(REVIEW);
      expect(text).toContain(`Quiet film ${tag}`);
    }
    const shown = await otto.client.from("guide_recommendations").select("*").eq("id", row.id);
    expect(shown.data).toEqual([
      expect.objectContaining({ id: row.id, caption: null, rating: null, experience: null }),
    ]);
  });

  it("isn't a post: in no feed, on no profile, in no search", async () => {
    const row = (await rowOf(lena, film))!;
    as(otto);
    const lists = await Promise.all([
      listDiscover(),
      listPostsAbout({
        type: "movie",
        title: `Quiet film ${tag}`,
        details: { year: "1999", director: "Somebody" },
        url: null,
      }),
      listRecommendationsPage(lena.username),
      guides.searchRecommendations({ query: `Quiet film ${tag}`, mine: false, offset: 0 }),
    ]);
    expect(JSON.stringify(lists)).not.toContain(row.id);
    await otto.client.from("follows").insert({ followed_id: lena.id }).throwOnError();
    const following = await otto.client.rpc("following_posts", { p_limit: 60 });
    expect(following.data?.map((post) => post.title)).toContain(`Loud game ${tag}`);
    expect(following.data?.map((post) => post.id)).not.toContain(row.id);
    // Its owner isn't told that it's one, either.
    as(lena);
    expect((await getItem(film))?.publication).toBeNull();
    expect((await getItem(film))?.pickId).toBe(row.id);
    expect((await listOwnPublications()).map(({ id }) => id)).not.toContain(row.id);
    expect(await getOwnPost(row.id)).toBeNull();
  });

  it("can't be liked, commented on or put in somebody else's collection", async () => {
    const row = (await rowOf(lena, film))!;
    const like = await otto.client
      .from("recommendation_likes")
      .insert({ publication_id: row.id } as never);
    expect(like.error).not.toBeNull();
    const comment = await otto.client
      .from("recommendation_comments")
      .insert({ publication_id: row.id, body: "Hello" } as never);
    expect(comment.error).not.toBeNull();
    as(otto);
    const own = await createCollection({
      name: "Mine",
      description: "",
      kind: "manual",
      visibility: "public",
    });
    if (!own.ok) throw new Error(own.error);
    const saved = await saveGuide(own.id, {
      revision: 1,
      title: "Mine",
      description: null,
      sections: [],
      entries: [{ id: randomUUID(), publicationId: row.id, sectionId: null, note: null }],
    });
    expect(saved.ok).toBe(false);
  });

  it("can be put in the reader's own library, without a word of the owner's", async () => {
    const row = (await rowOf(lena, film))!;
    as(otto);
    const kept = await keepFromPost(row.id);
    if (!kept.ok) throw new Error(kept.error);
    expect(kept).toMatchObject({ copy: { type: "movie", status: "saved" } });
    const { data } = await otto.client.from("items").select("*").eq("id", kept.copy.id).single();
    expect(data).toMatchObject({ title: `Quiet film ${tag}`, review: null, rating: null });
    expect(JSON.stringify(data)).not.toContain(REVIEW);
    expect(await getOwnCopies([row.id])).toMatchObject({ [row.id]: { id: kept.copy.id } });
    as(lena);
    expect(await keepFromPost(row.id)).toMatchObject({ ok: false });
  });

  it("doesn't show what's put in it later, unless that's a post", async () => {
    const later = await add(lena, { title: `Later ${tag}`, rating: 7 });
    const link = (item_id: string) =>
      lena.client
        .from("collection_items")
        .insert({ collection_id: collection, item_id })
        .throwOnError();
    await link(later);
    expect(await titles(page.slug, null)).toHaveLength(3);
    const now = await shareOf(collection);
    expect(now.things.find(({ itemId }) => itemId === later)).toMatchObject({ shared: false });
    expect(startingChoice(now)).not.toContain(later);
    expect(startingChoice(now)).toHaveLength(3);

    // Shared with Community, it's in there like any post of hers, and leaves with it.
    const { post } = await shareItem(lena.client as never, lena.id, later);
    expect(await titles(page.slug, null)).toContain(`Later ${tag}`);
    expect((await setPublicationStatus(post!, "unpublished")).ok).toBe(true);
    expect(await titles(page.slug, null)).not.toContain(`Later ${tag}`);
    await setCollectionMembership(collection, [later], false);
    expect(await titles(page.slug, null)).toHaveLength(3);
  });

  it("isn't overwritten from a window that's behind", async () => {
    const stale = await chooseShown({
      collectionId: collection,
      revision: 1,
      itemIds: [film],
      entryIds: [],
    });
    expect(stale).toMatchObject({ ok: false, conflict: true });
    expect(await titles(page.slug, null)).toHaveLength(3);
    // Switching isn't a change to what's in it, so an open window stays good.
    const { revision } = await shareOf(collection);
    await setCollectionVisibility(collection, "private");
    await setCollectionVisibility(collection, "public");
    expect(await shareOf(collection)).toMatchObject({ revision });
  });

  it("lets go of what's in Trash at once, and has it back when it's restored", async () => {
    const media = (await rowOf(lena, project))!.publication_media[0];
    expect(await pictureSeen(media, null)).toBe(true);
    await moveToTrash(project);
    for (const reader of [null, otto, lena]) {
      expect(await titles(page.slug, reader)).not.toContain(`Tool ${tag}`);
    }
    expect(await pictureSeen(media, null)).toBe(false);
    // Its owner is told why, and can go on arranging the rest.
    const own = (await guides.getOwnGuide(page.id))!;
    expect(own).toMatchObject({ count: 2, unavailable: 1 });
    expect(own.entries.find((entry) => entry.inTrash)?.ownTitle).toBe(`Tool ${tag}`);
    expect((await saveGuide(page.id, toSaveInput(draftFrom(own), own.revision))).ok).toBe(true);
    expect((await shareOf(collection)).hidden).toHaveLength(1);

    await restoreFromTrash(project);
    expect(await titles(page.slug, null)).toContain(`Tool ${tag}`);
    expect(await pictureSeen(media, null)).toBe(true);
  });

  it("keeps notes and order when it's shared again with less or more", async () => {
    const own = (await guides.getOwnGuide(page.id))!;
    const input = toSaveInput(draftFrom(own), own.revision);
    const reversed = input.entries.toReversed().map((entry, index) => ({
      ...entry,
      note: index === 0 ? "Start with this one" : null,
    }));
    const arranged = await saveGuide(page.id, { ...input, entries: reversed });
    if (!arranged.ok) throw new Error(arranged.error);
    const first = arranged.guide.entries[0].recommendation!.title;
    const without = [project, film, game].filter((id) => id !== project);
    const again = await share(collection, without);
    expect(again.slug).toBe(page.slug);
    const now = (await guides.getPublicGuide(page.slug))!;
    expect(now.entries.map(({ recommendation }) => recommendation.title)).not.toContain(
      `Tool ${tag}`,
    );
    if (first !== `Tool ${tag}`) expect(now.entries[0].note).toBe("Start with this one");
    // It's still in the collection, as something only she sees there.
    const kept = (await shareOf(collection)).things.find(({ itemId }) => itemId === project);
    expect(kept).toMatchObject({ shared: false });
    // Taken out, it's private at once, and so is its picture.
    const row = (await rowOf(lena, project))!;
    expect(await pictureSeen(row.publication_media[0], null)).toBe(false);
    await share(collection, [project, film, game]);
    expect(await titles(page.slug, null)).toHaveLength(3);
  });

  it("is in the order its owner gives it", async () => {
    const order = (await shareOf(collection)).things.map(({ itemId }) => itemId);
    for (const ids of [order.toReversed(), order]) {
      expect(await reorderCollection(collection, ids)).toEqual({ ok: true });
      const { things } = await shareOf(collection);
      expect(things.map(({ itemId }) => itemId)).toEqual(ids);
      expect(await titles(page.slug, null)).toEqual(things.map(({ title }) => title));
    }
    // Somebody else can ask, but nothing moves: not in her list, and not for others.
    const shown = await titles(page.slug, null);
    as(otto);
    await reorderCollection(collection, order.toReversed());
    as(lena);
    expect((await shareOf(collection)).things.map(({ itemId }) => itemId)).toEqual(order);
    expect(await titles(page.slug, null)).toEqual(shown);
  });

  it("becomes a post when its owner shares it, and a pick again when they take that back", async () => {
    const before = (await rowOf(lena, film))!;
    const shared = await shareItem(lena.client as never, lena.id, film);
    expect(shared.post).toBe(before.id);
    const post = await anonClient()
      .from("public_recommendations")
      .select("caption, rating")
      .eq("id", before.id)
      .single();
    expect(post.data).toEqual({ caption: REVIEW, rating: 9 });
    as(null);
    let entry = (await guides.getPublicGuide(page.slug))!.entries.find(
      ({ recommendation }) => recommendation.id === before.id,
    );
    expect(entry?.recommendation).toMatchObject({ caption: REVIEW, rating: 9 });
    expect(entry?.recommendation.onlyHere).toBeUndefined();

    // Taking the post back takes it off the page, until it's shared there again.
    as(lena);
    expect((await setPublicationStatus(before.id, "unpublished")).ok).toBe(true);
    expect(await titles(page.slug, null)).not.toContain(`Quiet film ${tag}`);
    await share(collection, [project, film, game]);
    as(null);
    entry = (await guides.getPublicGuide(page.slug))!.entries.find(
      ({ recommendation }) => recommendation.id === before.id,
    );
    expect(entry?.recommendation).toMatchObject({ onlyHere: true, caption: null, rating: null });
    const gone = await anonClient().from("public_recommendations").select("id").eq("id", before.id);
    expect(gone.data).toEqual([]);
  });

  it("closes in the moment it's made private, with all that was only in there", async () => {
    const [row, post] = [(await rowOf(lena, project))!, (await rowOf(lena, game))!];
    const [media] = row.publication_media;
    expect(await pictureSeen(media, otto)).toBe(true);
    const before = await titles(page.slug, otto);
    expect(await setCollectionVisibility(page.id, "private")).toEqual({ ok: true });
    for (const reader of [otto, null]) {
      expect(await titles(page.slug, reader)).toBeNull();
      expect(await pictureSeen(media, reader)).toBe(false);
      as(reader);
      const { guides: listed } = await guides.listPublicGuides({ username: lena.username });
      expect(listed.map(({ id }) => id)).not.toContain(page.id);
      if (reader) expect(await keepFromPost(row.id)).toMatchObject({ ok: false });
    }
    const shown = await otto.client.from("guide_recommendations").select("id").eq("id", row.id);
    expect(shown.data).toEqual([]);
    // A post is a post, whatever collection it's in.
    const still = await anonClient().from("public_recommendations").select("id").eq("id", post.id);
    expect(still.data).toHaveLength(1);

    // What was chosen is kept for the next time.
    as(lena);
    expect(startingChoice(await shareOf(collection))).toHaveLength(3);
    expect(await setCollectionVisibility(page.id, "public")).toEqual({ ok: true });
    expect(await titles(page.slug, otto)).toEqual(before);
    expect(await pictureSeen(media, otto)).toBe(true);
  });

  it("goes with what it's about, picture and all", async () => {
    const item = await add(lena, { title: `Gone ${tag}` });
    await picture(lena, item);
    const other = await collect(lena, "Another", [item]);
    const shared = await share(other, [item]);
    const row = (await rowOf(lena, item))!;
    const media = row.publication_media[0];
    expect(await pictureSeen(media, null)).toBe(true);
    await moveToTrash(item);
    expect((await deleteForever(item)).ok).toBe(true);
    const left = await lena.client.from("publications").select("id").eq("id", row.id);
    expect(left.data).toEqual([]);
    const files = await lena.client.storage.from("publication-media").list(`${lena.id}/${row.id}`);
    expect(files.data).toEqual([]);
    expect(await titles(shared.slug, null)).toEqual([]);
  });

  it("leaves nothing public behind when it's deleted, and everything with its owner", async () => {
    const row = (await rowOf(lena, project))!;
    expect((await deleteCollection(collection)).ok).toBe(true);
    expect(await titles(page.slug, otto)).toBeNull();
    expect(await pictureSeen(row.publication_media[0], otto)).toBe(false);
    expect(await guides.getOwnGuide(page.id)).toBeNull();
    for (const item of [project, film, game]) expect(await getItem(item)).not.toBeNull();
  });
});

describe("changing what's in a public collection", () => {
  const revisionOf = async (id: string) => (await shareOf(id)).revision;

  it("takes what leaves it away from others at once", async () => {
    const [stays, goes, post] = await Promise.all([
      add(lena, { title: `Stays ${tag}` }),
      add(lena, { title: `Goes ${tag}` }),
      add(lena, { type: "movie", title: `Posted ${tag}`, rating: 8 }),
    ]);
    await shareItem(lena.client as never, lena.id, post);
    const collection = await collect(lena, "Changing", [stays, goes, post]);
    const { id, slug } = await share(collection, [stays, goes, post]);
    expect(await titles(slug, null)).toHaveLength(3);
    const before = await revisionOf(id);

    expect(await setCollectionMembership(collection, [goes], false)).toEqual({
      ok: true,
      changed: 1,
      gone: true,
    });
    expect((await titles(slug, null))?.sort()).toEqual([`Posted ${tag}`, `Stays ${tag}`]);
    // An editor that was open before would have put it back.
    expect(await revisionOf(id)).not.toBe(before);
    expect(
      await chooseShown({
        collectionId: collection,
        revision: before,
        itemIds: [stays, goes, post],
        entryIds: [],
      }),
    ).toMatchObject({ ok: false, conflict: true });

    // Also without the app, and what's a post stays one everywhere else.
    await lena.client
      .from("collection_items")
      .delete()
      .eq("collection_id", collection)
      .eq("item_id", post)
      .throwOnError();
    expect(await titles(slug, otto)).toEqual([`Stays ${tag}`]);
    expect(await rowOf(lena, post)).toMatchObject({ status: "published" });
  });

  it("says what a change means for others, and only then", async () => {
    const [first, second] = await Promise.all([
      add(lena, { title: `First ${tag}` }),
      add(lena, { title: `Second ${tag}`, rating: 7 }),
    ]);
    const quiet = await collect(lena, "Quiet", [first]);
    expect(await setCollectionMembership(quiet, [second], true)).toEqual({ ok: true, changed: 1 });
    expect(await setCollectionMembership(quiet, [second], false)).toEqual({ ok: true, changed: 1 });

    const shared = await collect(lena, "Shared", [first]);
    const { slug } = await share(shared, [first]);
    const asked = (id: string, title: string) => ({
      collection: { id: shared, name: "Shared" },
      things: [expect.objectContaining({ itemId: id, title: `${title} ${tag}`, shared: false })],
    });
    expect(await setCollectionMembership(shared, [second], true)).toEqual({
      ok: true,
      changed: 1,
      ask: asked(second, "Second"),
    });
    // It was there already: nothing to say.
    expect(await setCollectionMembership(shared, [second], true)).toEqual({ ok: true, changed: 0 });
    expect(await titles(slug, null)).toEqual([`First ${tag}`]);
    // Others never saw it there, so nobody loses sight of it.
    expect(await setCollectionMembership(shared, [second], false)).toEqual({
      ok: true,
      changed: 1,
    });
    expect(await moveItemToCollection(first, shared, quiet)).toEqual({ ok: true, gone: true });
    expect(await titles(slug, null)).toEqual([]);
    // Back again it's private there until she says so once more.
    expect(await moveItemToCollection(first, quiet, shared)).toEqual({
      ok: true,
      ask: asked(first, "First"),
    });
    expect(await titles(slug, null)).toEqual([]);

    // A post shows by itself: that was said when it was posted.
    await shareItem(lena.client as never, lena.id, second);
    expect(await setCollectionMembership(shared, [second], true)).toEqual({ ok: true, changed: 1 });
    expect(await titles(slug, null)).toEqual([`Second ${tag}`]);
  });

  it("shows what was added once its owner says so, and only that", async () => {
    const [here, later, note] = await Promise.all([
      add(lena, { title: `Here ${tag}` }),
      add(lena, { title: `Later ${tag}`, review: REVIEW, rating: 3 }),
      add(lena, { type: "note", title: `Mine ${tag}`, description: "Quit my job" }),
    ]);
    const collection = await collect(lena, "Growing", [here]);
    const { slug } = await share(collection, [here]);
    const added = await setCollectionMembership(collection, [later, note], true);
    if (!added.ok) throw new Error(added.error);
    expect(new Map(added.ask?.things.map(({ itemId, own }) => [itemId, own]))).toEqual(
      new Map([
        [later, null],
        [note, "note"],
      ]),
    );
    expect(await answerShown(collection, [later], [note])).toEqual({ ok: true, shown: 1 });
    expect((await titles(slug, null))?.sort()).toEqual([`Here ${tag}`, `Later ${tag}`]);
    expect(JSON.stringify(await guides.getPublicGuide(slug))).not.toContain(REVIEW);
    // Both have been asked about, so switching doesn't bring the question back.
    await setCollectionVisibility(collection, "private");
    expect(await setCollectionVisibility(collection, "public")).toEqual({ ok: true });
    // She can still change her mind, and others read all of a note then.
    expect(await answerShown(collection, [note], [])).toEqual({ ok: true, shown: 1 });
    expect(JSON.stringify(await guides.getPublicGuide(slug))).toContain("Quit my job");
    // "Keep it private" never takes away what others see already.
    expect(await answerShown(collection, [], [later])).toEqual({ ok: true, shown: 0 });
    expect(await titles(slug, null)).toHaveLength(3);

    // Its own page says where others see it.
    expect((await getItem(later))?.shownIn).toEqual([{ title: "Growing", slug }]);
    await setCollectionVisibility(collection, "private");
    expect((await getItem(later))?.shownIn ?? []).toEqual([]);
    await setCollectionVisibility(collection, "public");

    // Nobody else can add to it, whatever they name.
    as(otto);
    const his = await add(otto, { title: `His ${tag}` });
    expect(await answerShown(collection, [his], [])).toMatchObject({ ok: false });
    expect(await answerShown(collection, [], [later])).toMatchObject({ ok: false });
    expect(await titles(slug, null)).toHaveLength(3);
  });

  it("puts what was found in Community in her collection, and her own things in both lists", async () => {
    const his = await add(otto, { type: "book", title: `Otto's book ${tag}`, review: "Good" });
    const { post } = await shareItem(otto.client as never, otto.id, his);
    const mine = await add(lena, { title: `Hers ${tag}` });
    const picked = await pickThing(mine);
    if (!picked.ok) throw new Error(picked.error);
    const collection = await collect(lena, "Mixed", [], "public");
    const own = (await guides.getOwnGuide(collection))!;
    const entry = (publicationId: string) => ({
      ...{ id: randomUUID(), publicationId },
      sectionId: null,
      note: null,
    });
    const saved = await saveGuide(collection, {
      ...toSaveInput(draftFrom(own), own.revision),
      entries: [entry(post!), entry(picked.recommendation.id)],
    });
    if (!saved.ok) throw new Error(saved.error);
    expect(await titles(saved.guide.slug, null)).toEqual([`Otto's book ${tag}`, `Hers ${tag}`]);
    const now = await shareOf(collection);
    expect(now.things.map(({ itemId }) => itemId)).toEqual([mine]);
    expect(now.others).toEqual([
      expect.objectContaining({ title: `Otto's book ${tag}`, by: "Otto Reads" }),
    ]);
    expect(await getCollection(collection)).toMatchObject({ itemCount: 2 });
    // His book isn't in her library by that.
    expect(await getOwnCopies([post!])).toEqual({});

    // Unticked in the window, it's gone from the collection.
    const less = {
      collectionId: collection,
      revision: now.revision,
      itemIds: [mine],
      entryIds: [],
    };
    expect(await chooseShown(less)).toEqual({ ok: true, seen: 1 });
    expect(await titles(saved.guide.slug, null)).toEqual([`Hers ${tag}`]);
  });
});

describe("a smart collection", () => {
  it("shows nothing by itself, and what's ticked once it's public", async () => {
    const word = `smart-${tag}`;
    const { data: made } = await lena.client.from("tags").insert({ name: word }).select("id");
    const [quiet, posted] = [
      await add(lena, { title: `Quiet ${word}` }),
      await add(lena, { type: "movie", title: `Posted ${word}`, rating: 9 }),
    ];
    await lena.client
      .from("item_tags")
      .insert([quiet, posted].map((item_id) => ({ item_id, tag_id: made![0].id })))
      .throwOnError();
    await shareItem(lena.client as never, lena.id, posted);
    const created = await createCollection({
      name: word,
      description: "",
      kind: "smart",
      visibility: "public",
      rules: { tags: [made![0].id] },
    });
    if (!created.ok) throw new Error(created.error);
    expect(created.decide).toBe(true);
    expect(await titles(created.slug, null)).toEqual([]);
    const now = await shareOf(created.id);
    expect(now.things).toHaveLength(2);
    // Only what's in Community already is ticked to start with.
    expect(startingChoice(now)).toEqual([posted]);
    const choice = { collectionId: created.id, revision: now.revision, entryIds: [] };
    expect(await chooseShown({ ...choice, itemIds: [posted] })).toEqual({ ok: true, seen: 1 });
    expect(await titles(created.slug, otto)).toEqual([`Posted ${word}`]);

    // New matches are its owner's only.
    const later = await add(lena, { title: `Later ${word}` });
    await lena.client
      .from("item_tags")
      .insert({ item_id: later, tag_id: made![0].id })
      .throwOnError();
    expect((await shareOf(created.id)).things).toHaveLength(3);
    expect(await titles(created.slug, otto)).toEqual([`Posted ${word}`]);

    const details = { name: word, description: "", rules: { tags: [made![0].id] } };
    await updateCollection(created.id, { ...details, visibility: "private" });
    expect(await titles(created.slug, otto)).toBeNull();
    expect(await updateCollection(created.id, { ...details, visibility: "public" })).toEqual({
      ok: true,
    });
    expect(await titles(created.slug, otto)).toEqual([`Posted ${word}`]);
  });
});

describe("what kind of thing it is", () => {
  it("follows the thing itself, and shows nothing that wasn't shown before", async () => {
    const film = await add(lena, {
      type: "movie",
      title: `Series ${tag}`,
      status: "completed",
      rating: 9,
      metadata: { details: { director: "Ann Example", year: "2019", runtime: "50 min" } },
    });
    await shareItem(lena.client as never, lena.id, film);
    await lena.client
      .from("publications")
      .update({ shows_experience: true })
      .eq("item_id", film)
      .throwOnError();
    const read = async () => {
      const { data } = await lena.client
        .from("publications")
        .select("id, type, details, experience, status")
        .eq("item_id", film)
        .single()
        .throwOnError();
      return data;
    };
    const before = await read();
    expect(before).toMatchObject({ type: "movie", status: "published", experience: "completed" });
    expect(before.details).toMatchObject({ director: "Ann Example", year: "2019" });

    // Not by itself: it's still a film in the library.
    const alone = await lena.client
      .from("publications")
      .update({ type: "tv_show" })
      .eq("id", before.id);
    expect(alone.error?.code).toBe("42501");

    await lena.client
      .from("items")
      .update({ type: "tv_show", metadata: { details: { creator: "Not shared yet" } } })
      .eq("id", film)
      .throwOnError();
    expect(await read()).toMatchObject({
      id: before.id,
      type: "tv_show",
      details: { year: "2019" },
      experience: "completed",
      status: "published",
    });
    expect(JSON.stringify((await read()).details)).not.toContain("Not shared yet");
  });
});

describe("tidying up", () => {
  it("lets go of what's in no collection anymore, but not of what was just prepared", async () => {
    const [once, posted] = [
      await add(lena, { title: `Once ${tag}` }),
      await add(lena, { type: "book", title: `Book ${tag}`, review: REVIEW }),
    ];
    await picture(lena, once);
    const post = await shareItem(lena.client as never, lena.id, posted);
    await setPublicationStatus(post.post!, "unpublished");
    const collection = await collect(lena, "Short-lived", [once, posted]);
    await share(collection, [once, posted]);
    const row = (await rowOf(lena, once))!;
    expect((await deleteCollection(collection)).ok).toBe(true);
    await settle();
    // Only just taken out: somebody may be putting it somewhere else right now.
    expect(await rowOf(lena, once)).toMatchObject({ status: "in_collection" });
    sql(
      `set session_replication_role = replica; update public.publications set updated_at = now() - interval '1 hour' where user_id = '${lena.id}' and status = 'in_collection'`,
    );
    await tidyPicks(lena.client as never, lena.id);
    expect(await rowOf(lena, once)).toBeNull();
    const files = await lena.client.storage.from("publication-media").list(`${lena.id}/${row.id}`);
    expect(files.data).toEqual([]);
    // It was a post before: that's kept, and stays private.
    expect(await rowOf(lena, posted)).toMatchObject({ id: post.post, status: "unpublished" });
  });
});

describe("the editor", () => {
  it("can put something private among what others see", async () => {
    const item = await add(lena, { type: "note", title: "Tips", description: "Book early." });
    const picked = await pickThing(item);
    if (!picked.ok) throw new Error(picked.error);
    expect(picked.recommendation).toMatchObject({
      onlyHere: true,
      title: "Tips",
      description: "Book early.",
    });
    as(otto);
    expect(await pickThing(item)).toMatchObject({ ok: false });
  });
});

describe("other people's things", () => {
  it("can't be shared by naming them", async () => {
    const mine = await add(otto, { title: `Otto's ${tag}`, notes: NOTES });
    const collection = await collect(lena, "Sneaky", [], "public");
    const { revision, slug } = await shareOf(collection);
    const choice = { collectionId: collection, revision, itemIds: [mine], entryIds: [] };
    expect(await chooseShown(choice)).toEqual({ ok: true, seen: 0 });
    expect(await answerShown(collection, [mine], [])).toEqual({ ok: true, shown: 0 });
    expect(await setCollectionMembership(collection, [mine], true)).toMatchObject({ ok: false });
    expect(await titles(slug, null)).toEqual([]);
    expect(await rowOf(otto, mine)).toBeNull();
    // Nor by writing to the database directly.
    const direct = await lena.client
      .from("publications")
      .insert({ item_id: mine, type: "website", title: "x", status: "in_collection" })
      .select("id");
    expect(direct.error).not.toBeNull();
    as(otto);
    const now = { ...choice, revision: revision + 1 };
    for (const input of [choice, now])
      expect(await chooseShown(input)).toMatchObject({ ok: false });
    expect(await titles(slug, null)).toEqual([]);
  });
});
