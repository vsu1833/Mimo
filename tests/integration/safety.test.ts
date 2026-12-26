import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, deleteUser, onboardedUser } from "./helpers";

/**
 * Stage 16: blocking and preferences against the local database as real
 * users, so grants, policies and triggers all apply.
 */

type User = Awaited<ReturnType<typeof onboardedUser>>;
let alice: User;
let bob: User;
let carol: User;
let aliceRec: string;
let bobRec: string;
let carolRec: string;

async function publish(user: User, title: string) {
  const { data, error } = await user.client
    .from("publications")
    .insert({ type: "place", title, details: { city: "Blockville" } })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

const follow = (who: User, whom: User) =>
  who.client.from("follows").insert({ followed_id: whom.id });
const block = (who: User, whom: User, blocked = true) =>
  who.client.rpc("set_user_blocked", { p_username: whom.username, p_blocked: blocked });

beforeAll(async () => {
  [alice, bob, carol] = await Promise.all([
    onboardedUser("saf-alice", "Alice Safety"),
    onboardedUser("saf-bob", "Bob Safety"),
    onboardedUser("saf-carol", "Carol Safety"),
  ]);
  aliceRec = await publish(alice, "Alice's place");
  bobRec = await publish(bob, "Bob's place");
  carolRec = await publish(carol, "Carol's place");
});

afterAll(async () => {
  for (const user of [alice, bob, carol].filter(Boolean)) await deleteUser(user.id);
});

describe("blocking", () => {
  it("rejects blocking yourself, nobody, or while signed out", async () => {
    expect((await block(alice, alice)).error?.code).toBe("22023");
    const missing = await alice.client.rpc("set_user_blocked", {
      p_username: "nobody_like_this_1",
      p_blocked: true,
    });
    expect(missing.error?.code).toBe("P0002");
    const anon = await anonClient().rpc("set_user_blocked", {
      p_username: alice.username,
      p_blocked: true,
    });
    expect(anon.error).not.toBeNull();
  });

  it("ends follows both ways, once however often it's asked", async () => {
    expect((await follow(alice, bob)).error).toBeNull();
    expect((await follow(bob, alice)).error).toBeNull();
    const { error: commentError } = await bob.client
      .from("recommendation_comments")
      .insert({ publication_id: aliceRec, body: "First!" });
    expect(commentError).toBeNull();

    const results = await Promise.all([block(alice, bob), block(alice, bob)]);
    for (const { data, error } of results) {
      expect(error).toBeNull();
      expect(data).toBe(true);
    }
    const { count } = await adminClient()
      .from("user_blocks")
      .select("*", { count: "exact", head: true })
      .eq("blocker_id", alice.id);
    expect(count).toBe(1);
    const { data: follows } = await adminClient()
      .from("follows")
      .select("id")
      .in("follower_id", [alice.id, bob.id]);
    expect(follows).toEqual([]);
  });

  it("stops following and interacting in both directions, straight at the API", async () => {
    for (const [who, whom, rec] of [
      [bob, alice, aliceRec],
      [alice, bob, bobRec],
    ] as const) {
      expect((await follow(who, whom)).error?.code).toBe("42501");
      const like = await who.client.from("recommendation_likes").insert({ publication_id: rec });
      expect(like.error?.code).toBe("42501");
      const comment = await who.client
        .from("recommendation_comments")
        .insert({ publication_id: rec, body: "Hello?" });
      expect(comment.error?.code).toBe("42501");
    }
    // Editing an old comment is taking part too.
    const { error } = await bob.client
      .from("recommendation_comments")
      .update({ body: "Second!" })
      .eq("publication_id", aliceRec)
      .eq("user_id", bob.id);
    expect(error?.code).toBe("42501");
  });

  it("refuses with the same words as for any unavailable profile", async () => {
    const refused = await follow(bob, alice);
    const missing = await bob.client
      .from("follows")
      .insert({ followed_id: "00000000-0000-4000-8000-000000000000" });
    expect(refused.error?.message).toBe(missing.error?.message);
  });

  it("hides them from each other on every public route", async () => {
    for (const [viewer, other, rec] of [
      [bob, alice, aliceRec],
      [alice, bob, bobRec],
    ] as const) {
      const c = viewer.client;
      const [profiles, publicProfiles, recommendation, listed, people, named, related] =
        await Promise.all([
          c.from("profiles").select("id").eq("id", other.id),
          c.from("public_profiles").select("id").eq("id", other.id),
          c.from("public_recommendations").select("id").eq("id", rec),
          c.rpc("discover_recommendations", { p_query: "Blockville", p_limit: 60 }),
          c.rpc("discover_profiles", { p_sort: "active", p_limit: 60 }),
          c.rpc("discover_profiles", { p_query: other.username }),
          c.rpc("related_to_recommendation", { p_id: carolRec }),
        ]);
      expect(profiles.data).toEqual([]);
      expect(publicProfiles.data).toEqual([]);
      expect(recommendation.data).toEqual([]);
      expect(listed.data!.map((r) => r.id)).toContain(carolRec);
      expect(listed.data!.map((r) => r.id)).not.toContain(rec);
      expect(people.data!.map((p) => p.id)).not.toContain(other.id);
      expect(named.data).toEqual([]);
      expect(related.error).toBeNull();
      expect(related.data!.map((r) => r.id)).not.toContain(rec);
      const { data: search } = await c.rpc("search_places", { p_query: "place", p_limit: 60 });
      expect(search!.map((r) => r.id)).not.toContain(rec);
      const { data: explore } = await c.rpc("explore_sections", { p_limit: 60 });
      expect(explore!.map((r) => r.id)).not.toContain(rec);
    }
  });

  it("hides the blocked person's comments on the blocker's things, for everyone", async () => {
    for (const client of [alice.client, bob.client, carol.client, anonClient()]) {
      const { data } = await client
        .from("public_comments")
        .select("body")
        .eq("publication_id", aliceRec);
      expect(data).toEqual([]);
    }
    const { data } = await anonClient()
      .from("public_recommendations")
      .select("comment_count")
      .eq("id", aliceRec)
      .single();
    expect(Number(data!.comment_count)).toBe(0);
  });

  it("changes nothing for other people, and deletes nothing", async () => {
    for (const client of [carol.client, anonClient()]) {
      const { data } = await client
        .from("public_recommendations")
        .select("id")
        .in("id", [aliceRec, bobRec]);
      expect(data).toHaveLength(2);
    }
    const { count } = await adminClient()
      .from("recommendation_comments")
      .select("*", { count: "exact", head: true })
      .eq("publication_id", aliceRec);
    expect(count).toBe(1);
  });

  it("shows only the blocker their list, and never says who blocked you", async () => {
    const mine = await alice.client.from("own_blocks").select("username");
    expect(mine.data).toEqual([{ username: bob.username }]);
    for (const client of [bob.client, carol.client]) {
      expect((await client.from("own_blocks").select("*")).data).toEqual([]);
    }
    expect((await anonClient().from("own_blocks").select("*")).error).not.toBeNull();
    expect((await bob.client.from("user_blocks").select("*")).error?.code).toBe("42501");
    const forged = await bob.client
      .from("user_blocks")
      .insert({ blocker_id: carol.id, blocked_id: alice.id });
    expect(forged.error?.code).toBe("42501");
    const helper = await bob.client.rpc("hidden_people" as never);
    expect(helper.error).not.toBeNull();
    const schema = await bob.client.schema("private" as never).rpc("hidden_people" as never);
    expect(schema.error).not.toBeNull();
  });

  it("only the blocker can undo it, and follows don't come back", async () => {
    expect((await block(bob, alice, false)).error).toBeNull();
    expect((await follow(bob, alice)).error?.code).toBe("42501");

    expect((await block(alice, bob, false)).data).toBe(false);
    const { data } = await bob.client.from("profiles").select("id").eq("id", alice.id);
    expect(data).toHaveLength(1);
    const { data: follows } = await adminClient()
      .from("follows")
      .select("id")
      .in("follower_id", [alice.id, bob.id]);
    expect(follows).toEqual([]);
    expect((await follow(bob, alice)).error).toBeNull();
    const { data: comments } = await anonClient()
      .from("public_comments")
      .select("body")
      .eq("publication_id", aliceRec);
    expect(comments).toEqual([{ body: "First!" }]);
  });

  it("wins when a follow arrives at the same moment", async () => {
    await bob.client.from("follows").delete().eq("followed_id", alice.id);
    await Promise.all([follow(bob, alice), block(alice, bob), follow(alice, bob)]);
    const { data } = await adminClient()
      .from("follows")
      .select("id")
      .in("follower_id", [alice.id, bob.id]);
    expect(data).toEqual([]);
    await block(alice, bob, false);
  });
});

describe("preferences", () => {
  it("are on by default, and only your own", async () => {
    const { data } = await alice.client.from("user_preferences").select("*");
    expect(data).toEqual([]);
    const { error } = await alice.client
      .from("user_preferences")
      .insert({ suggest_profile: false, notify_likes: false });
    expect(error).toBeNull();
    expect((await bob.client.from("user_preferences").select("*")).data).toEqual([]);
    const { data: changed } = await bob.client
      .from("user_preferences")
      .update({ notify_likes: true })
      .eq("user_id", alice.id)
      .select("user_id");
    expect(changed).toEqual([]);
    const forged = await bob.client.from("user_preferences").insert({ user_id: carol.id } as never);
    expect(forged.error?.code).toBe("42501");
    expect((await anonClient().from("user_preferences").select("*")).error?.code).toBe("42501");
  });

  it("keep someone out of suggestions but not out of search", async () => {
    const { data: suggested } = await carol.client.rpc("discover_profiles", {
      p_sort: "active",
      p_limit: 60,
    });
    const ids = suggested!.map((person) => person.id);
    expect(ids).toContain(bob.id);
    expect(ids).not.toContain(alice.id);
    const { data: found } = await carol.client.rpc("discover_profiles", {
      p_query: alice.username,
    });
    expect(found!.map((person) => person.id)).toEqual([alice.id]);
  });
});

describe("limits", () => {
  it("slow down rapid commenting", async () => {
    const attempt = () =>
      carol.client.from("recommendation_comments").insert({ publication_id: bobRec, body: "hi" });
    for (let i = 0; i < 20; i++) expect((await attempt()).error).toBeNull();
    expect((await attempt()).error?.code).toBe("PT429");
  });
});
