import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, deleteUser, signedInUser, uniqueUsername } from "./helpers";

/**
 * Stage 11: following, discovery and the Taste Board against the local
 * database as real users, so Row Level Security, grants, constraints and
 * triggers all apply. Checks that relationships can only be changed by their
 * owner, that counts come from real rows, that only published
 * recommendations can be featured, and that nothing private leaks into the
 * public profile reads.
 */

type User = Awaited<ReturnType<typeof signedInUser>> & { username: string; name: string };

let alice: User;
let bob: User;
let carol: User;
let dave: User;
let newcomer: Awaited<ReturnType<typeof signedInUser>>;

const PRIVATE_NOTE = "secret-note-social-5d1e: spare key under the plant";
const PRIVATE_TAG = "secret-tag-social-88aa";
const PRIVATE_COLLECTION = "secret-collection-social-77bc";

async function onboard(label: string, name: string, interests: string[]): Promise<User> {
  const user = await signedInUser(label);
  const username = uniqueUsername(label.replace(/-/g, "_"));
  const { error } = await user.client
    .from("profiles")
    .update({
      username,
      display_name: name,
      interests,
      bio: `${name} likes good things.`,
      onboarded_at: new Date().toISOString(),
    })
    .eq("id", user.id);
  if (error) throw error;
  return { ...user, username, name };
}

beforeAll(async () => {
  alice = await onboard("soc-alice", "Alice Social", ["food", "books", "travel"]);
  bob = await onboard("soc-bob", "Bob Social", ["books", "movies"]);
  carol = await onboard("soc-carol", "Carol Social", ["gaming"]);
  dave = await onboard("soc-dave", "Dave Social", ["books", "food"]);
  newcomer = await signedInUser("soc-new");

  // Alice keeps private things in her library: none of it may ever surface.
  const { data: item, error } = await alice.client
    .from("items")
    .insert({ type: "place", title: "Hidden Bistro", notes: PRIVATE_NOTE })
    .select("id")
    .single();
  if (error) throw error;
  const { data: tag } = await alice.client
    .from("tags")
    .insert({ name: PRIVATE_TAG })
    .select("id")
    .single();
  if (tag) await alice.client.from("item_tags").insert({ item_id: item.id, tag_id: tag.id });
  const { data: collection } = await alice.client
    .from("collections")
    .insert({ name: PRIVATE_COLLECTION, visibility: "private" })
    .select("id")
    .single();
  if (collection) {
    await alice.client
      .from("collection_items")
      .insert({ collection_id: collection.id, item_id: item.id });
  }
});

afterAll(async () => {
  await Promise.all(
    [alice, bob, carol, dave, newcomer].filter(Boolean).map((user) => deleteUser(user.id)),
  );
});

async function counts(id: string) {
  const { data, error } = await anonClient()
    .from("public_profiles")
    .select("followers_count, following_count, recommendations_count")
    .eq("id", id)
    .single();
  if (error) throw error;
  return {
    followers: Number(data.followers_count),
    following: Number(data.following_count),
    recommendations: Number(data.recommendations_count),
  };
}

async function follow(user: { client: User["client"] }, target: string) {
  return user.client.from("follows").insert({ followed_id: target }).select("*").single();
}

async function publish(user: User, values: Record<string, unknown>) {
  const { data, error } = await user.client
    .from("publications")
    .insert({ type: "place", title: "Café Lumen", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function board(user: User) {
  const { data, error } = await anonClient()
    .from("public_recommendations")
    .select("id, featured_position")
    .eq("author_username", user.username)
    .not("featured_position", "is", null)
    .order("featured_position");
  if (error) throw error;
  return data.map((row) => row.id);
}

describe("following", () => {
  it("lets Alice follow Bob, owned by Alice, with counts from real rows", async () => {
    const before = { alice: await counts(alice.id), bob: await counts(bob.id) };
    const { data, error } = await follow(alice, bob.id);
    expect(error).toBeNull();
    expect(data?.follower_id).toBe(alice.id);
    expect(data?.followed_id).toBe(bob.id);
    expect((await counts(bob.id)).followers).toBe(before.bob.followers + 1);
    expect((await counts(alice.id)).following).toBe(before.alice.following + 1);
  });

  it("prevents duplicate follows", async () => {
    const { error } = await follow(alice, bob.id);
    expect(error?.code).toBe("23505");
    expect((await counts(bob.id)).followers).toBe(1);
  });

  it("prevents following yourself", async () => {
    const { error } = await follow(alice, alice.id);
    expect(error?.code).toBe("42501");
  });

  it("only allows follows between finished profiles", async () => {
    expect((await follow(alice, newcomer.id)).error?.code).toBe("42501");
    expect((await follow(newcomer, alice.id)).error?.code).toBe("42501");
    expect((await follow(alice, "00000000-0000-4000-8000-000000000000")).error?.code).toBeTruthy();
  });

  it("never lets anyone create a follow on someone else's behalf", async () => {
    const { error } = await carol.client
      .from("follows")
      .insert({ follower_id: bob.id, followed_id: carol.id } as never);
    expect(error?.code).toBe("42501");
    const { data } = await bob.client.from("follows").select("id").eq("followed_id", carol.id);
    expect(data).toEqual([]);
  });

  it("never lets anyone remove or edit someone else's follow", async () => {
    const { data: removed } = await bob.client
      .from("follows")
      .delete()
      .eq("follower_id", alice.id)
      .select("id");
    // Bob is part of the row (he's followed), but only Alice can remove it.
    expect(removed).toEqual([]);
    const { data: carolRemoved } = await carol.client
      .from("follows")
      .delete()
      .eq("followed_id", bob.id)
      .select("id");
    expect(carolRemoved).toEqual([]);
    const { error: updateError } = await alice.client
      .from("follows")
      .update({ followed_id: carol.id } as never)
      .eq("followed_id", bob.id);
    expect(updateError?.code).toBe("42501");
    expect((await counts(bob.id)).followers).toBe(1);
  });

  it("keeps the follows table private to the people in each row", async () => {
    const { error: anonError } = await anonClient().from("follows").select("id");
    expect(anonError?.code).toBe("42501");
    const { data: carolSees } = await carol.client.from("follows").select("id");
    expect(carolSees).toEqual([]);
    const { data: bobSees } = await bob.client
      .from("follows")
      .select("follower_id")
      .eq("followed_id", bob.id);
    expect(bobSees?.map((row) => row.follower_id)).toEqual([alice.id]);
  });

  it("doesn't let anyone write counts", async () => {
    const { error } = await alice.client
      .from("public_profiles")
      .update({ followers_count: 9999 } as never)
      .eq("id", alice.id);
    expect(error).toBeTruthy();
    expect((await counts(alice.id)).followers).toBe(0);
  });

  it("lists followers and following publicly, with the viewer's follow state", async () => {
    const { data: followers, error } = await anonClient().rpc("profile_connections", {
      p_username: bob.username,
      p_direction: "followers",
    });
    expect(error).toBeNull();
    expect(followers?.map((row) => row.username)).toEqual([alice.username]);
    expect(followers?.[0].is_following).toBe(false);

    const { data: following } = await alice.client.rpc("profile_connections", {
      p_username: alice.username,
      p_direction: "following",
    });
    expect(following?.map((row) => row.username)).toEqual([bob.username]);
    expect(following?.[0].is_following).toBe(true);

    // Bob sees that Alice follows him.
    const { data: bobView } = await bob.client.rpc("profile_connections", {
      p_username: bob.username,
      p_direction: "followers",
    });
    expect(bobView?.[0].follows_you).toBe(true);

    const { data: searched } = await anonClient().rpc("profile_connections", {
      p_username: bob.username,
      p_direction: "followers",
      p_query: "alice social",
    });
    expect(searched).toHaveLength(1);
    const { data: none } = await anonClient().rpc("profile_connections", {
      p_username: bob.username,
      p_direction: "followers",
      p_query: "%",
    });
    expect(none).toEqual([]);
  });

  it("returns nothing for unfinished or unknown profiles", async () => {
    const { data } = await anonClient().rpc("profile_connections", {
      p_username: "no_such_person_here",
      p_direction: "followers",
    });
    expect(data).toEqual([]);
  });

  it("unfollows, and unfollowing again is harmless", async () => {
    const { data: first } = await alice.client
      .from("follows")
      .delete()
      .eq("follower_id", alice.id)
      .eq("followed_id", bob.id)
      .select("id");
    expect(first).toHaveLength(1);
    const { data: again, error } = await alice.client
      .from("follows")
      .delete()
      .eq("follower_id", alice.id)
      .eq("followed_id", bob.id)
      .select("id");
    expect(error).toBeNull();
    expect(again).toEqual([]);
    expect((await counts(bob.id)).followers).toBe(0);
    expect((await counts(alice.id)).following).toBe(0);
  });

  it("settles parallel follow requests on one row", async () => {
    const results = await Promise.all([follow(alice, carol.id), follow(alice, carol.id)]);
    expect(results.filter((result) => !result.error)).toHaveLength(1);
    expect(results.filter((result) => result.error?.code === "23505")).toHaveLength(1);
    expect((await counts(carol.id)).followers).toBe(1);
  });
});

describe("discovery", () => {
  // Open to signed-out visitors since Stage 14: the same people and fields
  // they can already see on public profiles.
  it("shows signed-out visitors finished profiles, with nothing personal", async () => {
    const { data, error } = await anonClient().rpc("discover_profiles", {
      p_sort: "recent",
      p_limit: 60,
    });
    expect(error).toBeNull();
    const ids = data?.map((row) => row.id) ?? [];
    expect(ids).toEqual(expect.arrayContaining([alice.id, bob.id, carol.id, dave.id]));
    expect(ids).not.toContain(newcomer.id);
    for (const row of data ?? []) {
      expect(row.is_following).toBe(false);
      expect(row.follows_you).toBe(false);
      expect(row.shared_interests).toEqual([]);
    }
  });

  it("never suggests yourself or unfinished profiles", async () => {
    const { data, error } = await bob.client.rpc("discover_profiles", {
      p_sort: "recent",
      p_limit: 60,
    });
    expect(error).toBeNull();
    const ids = data?.map((row) => row.id) ?? [];
    expect(ids).not.toContain(bob.id);
    expect(ids).not.toContain(newcomer.id);
    expect(ids).toEqual(expect.arrayContaining([alice.id, carol.id, dave.id]));
  });

  it("suggests people with shared interests first, and not people you follow", async () => {
    await follow(bob, dave.id);
    const { data } = await bob.client.rpc("discover_profiles", {
      p_sort: "suggested",
      p_limit: 60,
    });
    const ids = data?.map((row) => row.id) ?? [];
    expect(ids).not.toContain(dave.id);
    // Alice shares "books" with Bob; Carol shares nothing.
    expect(ids.indexOf(alice.id)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(alice.id)).toBeLessThan(ids.indexOf(carol.id));
    expect(data?.find((row) => row.id === alice.id)?.shared_interests).toEqual(["books"]);
  });

  it("finds people by username or display name, followed or not", async () => {
    const { data: byName } = await bob.client.rpc("discover_profiles", {
      p_query: "Dave Social",
    });
    expect(byName?.map((row) => row.id)).toEqual([dave.id]);
    expect(byName?.[0].is_following).toBe(true);
    const { data: byHandle } = await bob.client.rpc("discover_profiles", {
      p_query: `@${carol.username}`,
    });
    expect(byHandle?.[0].id).toBe(carol.id);
    const { data: wildcard } = await bob.client.rpc("discover_profiles", { p_query: "_" });
    expect(wildcard?.every((row) => row.username.includes("_"))).toBe(true);
  });

  it("browses by interest", async () => {
    const { data } = await carol.client.rpc("discover_profiles", {
      p_interest: "books",
      p_limit: 60,
    });
    const ids = data?.map((row) => row.id) ?? [];
    expect(ids).toEqual(expect.arrayContaining([alice.id, bob.id, dave.id]));
    expect(data?.every((row) => row.interests.includes("books"))).toBe(true);
  });

  it("ranks popular people by real followers only", async () => {
    const { data } = await alice.client.rpc("discover_profiles", {
      p_sort: "popular",
      p_limit: 60,
    });
    expect(data?.every((row) => Number(row.followers_count) > 0)).toBe(true);
    expect(data?.map((row) => row.id)).toEqual(expect.arrayContaining([carol.id, dave.id]));
  });
});

describe("Taste Board", () => {
  let first: string;
  let second: string;
  let third: string;
  let draft: string;

  beforeAll(async () => {
    first = await publish(alice, { title: "Café Lumen" });
    second = await publish(alice, { type: "movie", title: "Arrival", details: { year: "2016" } });
    third = await publish(alice, { type: "book", title: "Piranesi" });
    draft = await publish(alice, { type: "quote", title: "Draft", status: "unpublished" });
  });

  it("features your own published recommendations, in order", async () => {
    const { error } = await alice.client.rpc("set_taste_board", { p_ids: [second, first] });
    expect(error).toBeNull();
    expect(await board(alice)).toEqual([second, first]);
  });

  it("reorders, adds and removes, and the order persists", async () => {
    await alice.client.rpc("set_taste_board", { p_ids: [first, third, second] });
    expect(await board(alice)).toEqual([first, third, second]);
    await alice.client.rpc("feature_recommendation", { p_id: third, p_featured: false });
    expect(await board(alice)).toEqual([first, second]);
    await alice.client.rpc("feature_recommendation", { p_id: third, p_featured: true });
    expect(await board(alice)).toEqual([first, second, third]);
    // Adding again changes nothing.
    await alice.client.rpc("feature_recommendation", { p_id: third, p_featured: true });
    expect(await board(alice)).toEqual([first, second, third]);
  });

  it("never features an unpublished recommendation", async () => {
    const { error } = await alice.client.rpc("set_taste_board", { p_ids: [first, draft] });
    expect(error?.code).toBe("P0002");
    expect(await board(alice)).toEqual([first, second, third]);
    const { error: direct } = await alice.client
      .from("publications")
      .update({ featured_position: 9 })
      .eq("id", draft);
    expect(direct?.code).toBe("23514");
  });

  it("takes a recommendation off the board when it's unpublished or deleted", async () => {
    await alice.client.from("publications").update({ status: "unpublished" }).eq("id", second);
    expect(await board(alice)).toEqual([first, third]);
    // Publishing again doesn't put it back on its own.
    await alice.client.from("publications").update({ status: "published" }).eq("id", second);
    expect(await board(alice)).toEqual([first, third]);
    await alice.client.from("publications").delete().eq("id", third);
    expect(await board(alice)).toEqual([first]);
  });

  it("never lets anyone feature or reorder another person's recommendations", async () => {
    const { error } = await bob.client.rpc("set_taste_board", { p_ids: [first] });
    expect(error?.code).toBe("P0002");
    const { data } = await bob.client
      .from("publications")
      .update({ featured_position: 2 })
      .eq("id", first)
      .select("id");
    expect(data).toEqual([]);
    for (const featured of [true, false]) {
      const { error: featureError } = await bob.client.rpc("feature_recommendation", {
        p_id: first,
        p_featured: featured,
      });
      expect(featureError?.code).toBe("P0002");
    }
    // Bob clearing his own board doesn't touch Alice's.
    await bob.client.rpc("set_taste_board", { p_ids: [] });
    expect(await board(alice)).toEqual([first]);
    const { error: anonError } = await anonClient().rpc("set_taste_board", { p_ids: [] });
    expect(anonError).toBeTruthy();
  });

  it("holds at most 12, each once", async () => {
    const many = Array.from({ length: 13 }, () => first);
    expect((await alice.client.rpc("set_taste_board", { p_ids: many })).error?.code).toBe("22023");
    expect((await alice.client.rpc("set_taste_board", { p_ids: [first, first] })).error?.code).toBe(
      "22023",
    );
  });

  it("can't feature a saved item, only a recommendation", async () => {
    const { data: item } = await alice.client
      .from("items")
      .select("id")
      .eq("title", "Hidden Bistro")
      .single();
    const { error } = await alice.client.rpc("set_taste_board", { p_ids: [item!.id] });
    expect(error?.code).toBe("P0002");
  });
});

describe("following feed foundation", () => {
  it("returns recommendations by people you follow, and nothing else", async () => {
    await follow(bob, alice.id);
    const { data, error } = await bob.client
      .from("following_recommendations")
      .select("id, author_username");
    expect(error).toBeNull();
    expect(data?.length).toBeGreaterThan(0);
    expect(data?.every((row) => row.author_username === alice.username)).toBe(true);
    const { data: carolFeed } = await carol.client.from("following_recommendations").select("id");
    expect(carolFeed).toEqual([]);
    const { error: anonError } = await anonClient().from("following_recommendations").select("id");
    expect(anonError?.code).toBe("42501");
  });
});

describe("privacy", () => {
  it("public profile reads expose public fields only", async () => {
    const { data } = await anonClient()
      .from("public_profiles")
      .select("*")
      .eq("id", alice.id)
      .single();
    expect(Object.keys(data ?? {}).sort()).toEqual(
      [
        "avatar_path",
        "bio",
        "cover_path",
        "created_at",
        "display_name",
        "followers_count",
        "following_count",
        "id",
        "interests",
        "location",
        "onboarded_at",
        "recommendations_count",
        "social_links",
        "username",
        "website",
      ].sort(),
    );
    expect(JSON.stringify(data)).not.toContain(alice.email);
    const { data: unfinished } = await anonClient()
      .from("public_profiles")
      .select("id")
      .eq("id", newcomer.id);
    expect(unfinished).toEqual([]);
  });

  it("never shows private notes, tags, collections or emails in any public read", async () => {
    const reads = await Promise.all([
      anonClient().from("public_profiles").select("*").eq("id", alice.id),
      anonClient().from("public_recommendations").select("*").eq("author_username", alice.username),
      anonClient()
        .from("public_recommendation_types")
        .select("*")
        .eq("author_username", alice.username),
      anonClient().rpc("profile_connections", {
        p_username: alice.username,
        p_direction: "followers",
      }),
      bob.client.rpc("discover_profiles", { p_query: alice.username }),
      bob.client.from("following_recommendations").select("*"),
    ]);
    const text = JSON.stringify(reads.map((read) => read.data));
    for (const secret of [PRIVATE_NOTE, PRIVATE_TAG, PRIVATE_COLLECTION, "Hidden Bistro"]) {
      expect(text).not.toContain(secret);
    }
    for (const user of [alice, bob, carol, dave]) expect(text).not.toContain(user.email);
  });

  it("removes someone's follows when their account is deleted", async () => {
    const before = await counts(alice.id);
    expect(before.followers).toBeGreaterThan(0);
    await deleteUser(bob.id);
    const after = await counts(alice.id);
    expect(after.followers).toBe(before.followers - 1);
  });
});
