import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, deleteUser, signedInUser, uniqueUsername } from "./helpers";

/**
 * Stage 12: the following feed, likes and comments against the local
 * database as real users, so Row Level Security, grants, constraints and
 * triggers all apply.
 */

type User = Awaited<ReturnType<typeof signedInUser>> & { username: string };
let alice: User;
let bob: User;
let carol: User;
let newcomer: Awaited<ReturnType<typeof signedInUser>>;
let itemId: string;
let published: string;
let unpublished: string;
let doomed: string;
const PRIVATE_NOTE = "secret-note-engagement-41af: the spare key is under the fern";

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
  const { data, error } = await user.client
    .from("publications")
    .insert({ type: "place", title: "Café Lumen", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

beforeAll(async () => {
  alice = await onboard("eng-alice", "Alice Engagement");
  bob = await onboard("eng-bob", "Bob Engagement");
  carol = await onboard("eng-carol", "Carol Engagement");
  newcomer = await signedInUser("eng-new");

  const { data: item, error } = await alice.client
    .from("items")
    .insert({ type: "place", title: "Hidden Bistro", notes: PRIVATE_NOTE })
    .select("id")
    .single();
  if (error) throw error;
  itemId = item.id;

  published = await publish(alice, { item_id: itemId, caption: "Go early." });
  unpublished = await publish(alice, { title: "Draft Diner", status: "unpublished" });
  doomed = await publish(alice, { title: "Soon Gone" });

  const { error: followError } = await bob.client.from("follows").insert({ followed_id: alice.id });
  if (followError) throw followError;
});

afterAll(async () => {
  await Promise.all([alice, bob, carol, newcomer].filter(Boolean).map((u) => deleteUser(u.id)));
});

async function counts(id: string) {
  const { data } = await anonClient()
    .from("public_recommendations")
    .select("like_count, comment_count")
    .eq("id", id)
    .maybeSingle();
  return data ? { likes: Number(data.like_count), comments: Number(data.comment_count) } : null;
}

async function feed(user: { client: User["client"] }) {
  const { data, error } = await user.client
    .from("following_recommendations")
    .select("*")
    .order("published_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw error;
  return data;
}

describe("following feed", () => {
  it("shows followed people's published recommendations, newest first", async () => {
    const rows = await feed(bob);
    const ids = rows.map((row) => row.id);
    expect(ids).toEqual([doomed, published]);
    expect(rows.every((row) => row.author_username === alice.username)).toBe(true);
  });

  it("is empty for people who follow no one", async () => {
    expect(await feed(carol)).toEqual([]);
  });

  it("is not readable signed out", async () => {
    const { error } = await anonClient().from("following_recommendations").select("id");
    expect(error).toBeTruthy();
  });

  it("never includes private library data or account ids", async () => {
    const rows = await feed(bob);
    const text = JSON.stringify(rows);
    expect(text).not.toContain(PRIVATE_NOTE);
    expect(text).not.toContain(itemId);
    expect(text).not.toContain(alice.id);
    expect(text).not.toContain(alice.email);
    expect(Object.keys(rows[0])).not.toEqual(expect.arrayContaining(["user_id"]));
  });

  it("pages by position without repeats", async () => {
    const extra = [];
    for (let i = 0; i < 5; i += 1) extra.push(await publish(alice, { title: `Page ${i}` }));
    const seen: string[] = [];
    let cursor: { at: string; id: string } | null = null;
    for (;;) {
      let query = bob.client
        .from("following_recommendations")
        .select("id, published_at")
        .order("published_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(2);
      if (cursor) {
        query = query.or(
          `published_at.lt."${cursor.at}",and(published_at.eq."${cursor.at}",id.lt.${cursor.id})`,
        );
      }
      const { data, error } = await query;
      if (error) throw error;
      if (!data.length) break;
      seen.push(...data.map((row) => row.id!));
      const last = data.at(-1)!;
      cursor = { at: last.published_at!, id: last.id! };
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toEqual((await feed(bob)).map((row) => row.id));
    expect(seen.slice(0, 5)).toEqual([...extra].reverse());
  });

  it("drops unpublished and deleted recommendations at once", async () => {
    await alice.client.from("publications").update({ status: "unpublished" }).eq("id", published);
    expect((await feed(bob)).map((row) => row.id)).not.toContain(published);
    expect((await feed(bob)).map((row) => row.id)).not.toContain(unpublished);
    await alice.client.from("publications").update({ status: "published" }).eq("id", published);
    expect((await feed(bob)).map((row) => row.id)).toContain(published);
  });
});

describe("likes", () => {
  it("likes and unlikes, with real counts", async () => {
    const { error } = await bob.client
      .from("recommendation_likes")
      .insert({ publication_id: published });
    expect(error).toBeNull();
    expect((await counts(published))?.likes).toBe(1);
    await bob.client.from("recommendation_likes").delete().eq("publication_id", published);
    expect((await counts(published))?.likes).toBe(0);
  });

  it("allows one like per person, even when sent twice at once", async () => {
    const [a, b] = await Promise.all([
      bob.client.from("recommendation_likes").insert({ publication_id: published }),
      bob.client.from("recommendation_likes").insert({ publication_id: published }),
    ]);
    expect([a.error?.code, b.error?.code].filter(Boolean)).toEqual(["23505"]);
    const again = await bob.client
      .from("recommendation_likes")
      .insert({ publication_id: published });
    expect(again.error?.code).toBe("23505");
    expect((await counts(published))?.likes).toBe(1);
  });

  it("keeps who liked what private, and others' likes untouchable", async () => {
    const { data: seen } = await carol.client.from("recommendation_likes").select("*");
    expect(seen).toEqual([]);
    const { data: removed } = await carol.client
      .from("recommendation_likes")
      .delete()
      .eq("publication_id", published)
      .select("user_id");
    expect(removed).toEqual([]);
    expect((await counts(published))?.likes).toBe(1);
    const forged = await carol.client
      .from("recommendation_likes")
      .insert({ publication_id: published, user_id: bob.id });
    expect(forged.error?.code).toBe("42501");
    const { error: anonError } = await anonClient()
      .from("recommendation_likes")
      .select("*")
      .limit(1);
    expect(anonError).toBeTruthy();
  });

  it("refuses likes signed out, from unfinished profiles and on unavailable recommendations", async () => {
    const anon = await anonClient()
      .from("recommendation_likes")
      .insert({ publication_id: published });
    expect(anon.error).toBeTruthy();
    const unfinished = await newcomer.client
      .from("recommendation_likes")
      .insert({ publication_id: published });
    expect(unfinished.error?.code).toBe("42501");
    const draft = await bob.client
      .from("recommendation_likes")
      .insert({ publication_id: unpublished });
    expect(draft.error?.code).toBe("42501");
    const missing = await bob.client
      .from("recommendation_likes")
      .insert({ publication_id: "00000000-0000-4000-8000-000000000000" });
    expect(missing.error?.code).toBe("42501");
  });
});

describe("comments", () => {
  let bobComment: string;
  let carolComment: string;

  it("adds comments as plain, trimmed text, readable by anyone", async () => {
    const { data, error } = await bob.client
      .from("recommendation_comments")
      .insert({ publication_id: published, body: "  Lovely garden.\r\nGo early!  " })
      .select("id, body, edited_at")
      .single();
    expect(error).toBeNull();
    expect(data?.body).toBe("Lovely garden.\nGo early!");
    expect(data?.edited_at).toBeNull();
    bobComment = data!.id;

    const { data: rows } = await anonClient()
      .from("public_comments")
      .select("*")
      .eq("publication_id", published);
    expect(rows).toHaveLength(1);
    expect(rows![0].author_username).toBe(bob.username);
    expect(Object.keys(rows![0]).sort()).toEqual(
      [
        "author_avatar_path",
        "author_display_name",
        "author_username",
        "body",
        "created_at",
        "edited_at",
        "id",
        "publication_id",
      ].sort(),
    );
    expect((await counts(published))?.comments).toBe(1);
  });

  it("rejects blank, oversized and control-character comments", async () => {
    for (const body of ["   ", "\n\t", "x".repeat(1001), "bell\u0007"]) {
      const { error } = await bob.client
        .from("recommendation_comments")
        .insert({ publication_id: published, body });
      expect(error?.code, JSON.stringify(body)).toBe("23514");
    }
    const { error } = await bob.client
      .from("recommendation_comments")
      .insert({ publication_id: published, body: "y".repeat(1000) })
      .select("id")
      .single();
    expect(error).toBeNull();
    await bob.client.from("recommendation_comments").delete().eq("body", "y".repeat(1000));
  });

  it("lets people edit their own comments, marking them edited", async () => {
    const { data } = await bob.client
      .from("recommendation_comments")
      .update({ body: "Lovely garden. Go early for the pastries!" })
      .eq("id", bobComment)
      .select("body, edited_at");
    expect(data?.[0].edited_at).not.toBeNull();
  });

  it("never lets others edit or delete someone's comment", async () => {
    const { data: carolEdit } = await carol.client
      .from("recommendation_comments")
      .update({ body: "hijacked" })
      .eq("id", bobComment)
      .select("id");
    expect(carolEdit).toEqual([]);
    const { data: carolDelete } = await carol.client
      .from("recommendation_comments")
      .delete()
      .eq("id", bobComment)
      .select("id");
    expect(carolDelete).toEqual([]);
    // The recommendation's owner can remove it, but not rewrite it.
    const { data: ownerEdit } = await alice.client
      .from("recommendation_comments")
      .update({ body: "rewritten" })
      .eq("id", bobComment)
      .select("id");
    expect(ownerEdit).toEqual([]);
    const forged = await carol.client
      .from("recommendation_comments")
      .insert({ publication_id: published, body: "as bob", user_id: bob.id });
    expect(forged.error?.code).toBe("42501");
    const moved = await bob.client
      .from("recommendation_comments")
      .update({ publication_id: doomed })
      .eq("id", bobComment);
    expect(moved.error?.code).toBe("42501");
  });

  it("lets the recommendation owner remove comments on it", async () => {
    const { data } = await carol.client
      .from("recommendation_comments")
      .insert({ publication_id: published, body: "Overrated." })
      .select("id")
      .single();
    carolComment = data!.id;
    const { data: removed } = await alice.client
      .from("recommendation_comments")
      .delete()
      .eq("id", carolComment)
      .select("id");
    expect(removed).toEqual([{ id: carolComment }]);
  });

  it("lets people delete their own comments", async () => {
    const { data } = await carol.client
      .from("recommendation_comments")
      .insert({ publication_id: published, body: "Second thoughts." })
      .select("id")
      .single();
    const { data: removed } = await carol.client
      .from("recommendation_comments")
      .delete()
      .eq("id", data!.id)
      .select("id");
    expect(removed).toHaveLength(1);
  });

  it("refuses comments signed out, from unfinished profiles and on unavailable recommendations", async () => {
    const anon = await anonClient()
      .from("recommendation_comments")
      .insert({ publication_id: published, body: "hi" });
    expect(anon.error).toBeTruthy();
    const unfinished = await newcomer.client
      .from("recommendation_comments")
      .insert({ publication_id: published, body: "hi" });
    expect(unfinished.error?.code).toBe("42501");
    const draft = await bob.client
      .from("recommendation_comments")
      .insert({ publication_id: unpublished, body: "hi" });
    expect(draft.error?.code).toBe("42501");
  });

  it("hides comments and stops interactions while unpublished", async () => {
    await alice.client.from("publications").update({ status: "unpublished" }).eq("id", published);
    const { data: hidden } = await anonClient()
      .from("public_comments")
      .select("id")
      .eq("publication_id", published);
    expect(hidden).toEqual([]);
    expect(await counts(published)).toBeNull();
    const edit = await bob.client
      .from("recommendation_comments")
      .update({ body: "edit while hidden" })
      .eq("id", bobComment);
    expect(edit.error?.code).toBe("42501");
    const like = await carol.client
      .from("recommendation_likes")
      .insert({ publication_id: published });
    expect(like.error?.code).toBe("42501");

    await alice.client.from("publications").update({ status: "published" }).eq("id", published);
    const { data: back } = await anonClient()
      .from("public_comments")
      .select("id")
      .eq("publication_id", published);
    expect(back?.map((row) => row.id)).toEqual([bobComment]);
  });

  it("removes likes and comments with a deleted recommendation", async () => {
    await bob.client.from("recommendation_likes").insert({ publication_id: doomed });
    const { data: comment } = await bob.client
      .from("recommendation_comments")
      .insert({ publication_id: doomed, body: "Bye" })
      .select("id")
      .single();
    await alice.client.from("publications").delete().eq("id", doomed);
    const { data: likes } = await bob.client
      .from("recommendation_likes")
      .select("publication_id")
      .eq("publication_id", doomed);
    expect(likes).toEqual([]);
    const { data: comments } = await bob.client
      .from("recommendation_comments")
      .select("id")
      .eq("id", comment!.id);
    expect(comments).toEqual([]);
    expect((await feed(bob)).map((row) => row.id)).not.toContain(doomed);
  });

  it("never exposes private data through comments or counts", async () => {
    const reads = await Promise.all([
      anonClient().from("public_comments").select("*").eq("publication_id", published),
      anonClient().from("public_recommendations").select("*").eq("id", published),
    ]);
    const text = JSON.stringify(reads.map((read) => read.data));
    expect(text).not.toContain(PRIVATE_NOTE);
    expect(text).not.toContain(itemId);
    for (const user of [alice, bob, carol]) {
      expect(text).not.toContain(user.id);
      expect(text).not.toContain(user.email);
    }
  });
});
