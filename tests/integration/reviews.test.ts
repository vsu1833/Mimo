import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TablesUpdate } from "@/lib/supabase/database.types";
import { anonClient, deleteUser, makePng, onboardedUser } from "./helpers";

/**
 * A review is written once, in someone's own library, and is theirs alone
 * until they share it. These run against the local database as real people, so
 * what keeps it private is the database itself and not the app's screens.
 */

type User = Awaited<ReturnType<typeof onboardedUser>>;

let mira: User;
let noah: User;

const tag = randomUUID().slice(0, 8);
const REVIEW = `One of the most beautiful films (${tag}).`;
const NOTE = `watched it with my ex (${tag})`;

beforeAll(async () => {
  mira = await onboardedUser("rev-mira", "Mira");
  noah = await onboardedUser("rev-noah", "Noah");
});

afterAll(async () => {
  await Promise.all([mira, noah].filter(Boolean).map((user) => deleteUser(user.id)));
});

/** A film that has been seen, rated and reviewed. */
async function addFilm(user: User, values: Record<string, unknown> = {}) {
  const { data, error } = await user.client
    .from("items")
    .insert({
      type: "movie",
      title: `Interstellar ${tag}`,
      status: "completed",
      completed_on: "2026-12-20",
      rating: 9,
      review: REVIEW,
      notes: NOTE,
      ...values,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function share(user: User, itemId: string, values: Record<string, unknown> = {}) {
  const { data, error } = await user.client
    .from("publications")
    .insert({ type: "movie", title: `Interstellar ${tag}`, item_id: itemId, ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function seen(id: string, by = anonClient()) {
  const { data, error } = await by
    .from("public_recommendations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

describe("a review nobody shared", () => {
  it("can't be read by anyone else, in any way", async () => {
    const id = await addFilm(mira);
    for (const reader of [anonClient(), noah.client]) {
      const { data } = await reader.from("items").select("id, review, rating").eq("id", id);
      expect(data ?? []).toEqual([]);
    }
    const { data: posts } = await anonClient()
      .from("public_recommendations")
      .select("id")
      .eq("author_username", mira.username);
    expect(posts).toEqual([]);
    const { data: found } = await noah.client.rpc("search_library", { p_terms: [tag] });
    expect(JSON.stringify(found ?? [])).not.toContain(id);
  });

  it("can be searched for by its owner, notes and all", async () => {
    const id = await addFilm(mira, { title: "Another film", review: `Zyx${tag} was marvellous` });
    const { data, error } = await mira.client.rpc("search_library", { p_terms: [`zyx${tag}`] });
    expect(error).toBeNull();
    expect(JSON.stringify(data)).toContain(id);
  });

  it("isn't shared by being written, rated or changed", async () => {
    const id = await addFilm(mira);
    await mira.client.from("items").update({ review: "Second thoughts", rating: 7 }).eq("id", id);
    const { data } = await mira.client.from("publications").select("id").eq("item_id", id);
    expect(data).toEqual([]);
  });
});

describe("a review that's shared", () => {
  it("says what the library says, whatever else is sent along", async () => {
    const itemId = await addFilm(mira);
    const id = await share(mira, itemId, { caption: "Something else entirely", rating: 1 });
    expect(await seen(id)).toMatchObject({
      caption: REVIEW,
      rating: 9,
      experience: "completed",
      author_username: mira.username,
    });
  });

  it("never carries the private note, the date or which save it is", async () => {
    const itemId = await addFilm(mira);
    const text = JSON.stringify(await seen(await share(mira, itemId)));
    for (const secret of [NOTE, "2026-12-20", itemId, mira.id, mira.email]) {
      expect(text).not.toContain(secret);
    }
  });

  it("follows every change in the same moment", async () => {
    const itemId = await addFilm(mira, { type: "book", title: `Dune ${tag}` });
    const id = await share(mira, itemId, { type: "book", title: `Dune ${tag}` });
    const change = async (values: TablesUpdate<"items">) => {
      const { error } = await mira.client.from("items").update(values).eq("id", itemId);
      expect(error).toBeNull();
      return seen(id);
    };
    expect(await change({ review: "Better the second time." })).toMatchObject({
      caption: "Better the second time.",
      rating: 9,
    });
    expect(await change({ rating: 10 })).toMatchObject({ rating: 10 });
    expect(await change({ status: "in_progress", completed_on: null })).toMatchObject({
      experience: "in_progress",
    });
    // That someone only wants to read it isn't anyone's business.
    expect(await change({ status: "saved" })).toMatchObject({ experience: null });
    expect(await change({ review: null, rating: null })).toMatchObject({
      caption: null,
      rating: null,
    });
  });

  it("can't be made to say something the library doesn't", async () => {
    const itemId = await addFilm(mira);
    const id = await share(mira, itemId);
    await mira.client.from("publications").update({ caption: "Changed", rating: 2 }).eq("id", id);
    expect(await seen(id)).toMatchObject({ caption: REVIEW, rating: 9 });
    // How far someone got is worked out, never sent.
    const claimed = await mira.client
      .from("publications")
      .update({ experience: "completed" } as never)
      .eq("id", id);
    expect(claimed.error?.code).toBe("42501");
  });

  it("leaves out what its author keeps to themselves, also after changes", async () => {
    const itemId = await addFilm(mira);
    const id = await share(mira, itemId, { shows_rating: false, shows_experience: false });
    expect(await seen(id)).toMatchObject({ caption: REVIEW, rating: null, experience: null });
    await mira.client.from("items").update({ rating: 3, review: "Hm." }).eq("id", itemId);
    expect(await seen(id)).toMatchObject({ caption: "Hm.", rating: null, experience: null });
    await mira.client.from("publications").update({ shows_rating: true }).eq("id", id);
    expect(await seen(id)).toMatchObject({ rating: 3, experience: null });
  });

  it("can't be borrowed: a post of somebody else's save is refused", async () => {
    const itemId = await addFilm(mira);
    const { data, error } = await noah.client
      .from("publications")
      .insert({ type: "movie", title: "Not mine", item_id: itemId })
      .select("caption")
      .maybeSingle();
    expect(error).not.toBeNull();
    expect(JSON.stringify(data)).not.toContain(REVIEW);
  });
});

describe("taking a review back", () => {
  it("hides it at once and leaves the library as it was", async () => {
    const itemId = await addFilm(mira);
    const id = await share(mira, itemId);
    expect(await seen(id, noah.client)).not.toBeNull();
    const { error } = await mira.client
      .from("publications")
      .update({ status: "unpublished" })
      .eq("id", id);
    expect(error).toBeNull();
    for (const reader of [anonClient(), noah.client]) expect(await seen(id, reader)).toBeNull();
    const { data } = await mira.client
      .from("items")
      .select("status, rating, review, notes, completed_on")
      .eq("id", itemId)
      .single();
    expect(data).toEqual({
      status: "completed",
      rating: 9,
      review: REVIEW,
      notes: NOTE,
      completed_on: "2026-12-20",
    });
    // What's written meanwhile stays private, and is there when it's shared again.
    await mira.client.from("items").update({ review: "Changed my mind." }).eq("id", itemId);
    expect(await seen(id)).toBeNull();
    await mira.client.from("publications").update({ status: "published" }).eq("id", id);
    expect((await seen(id))?.caption).toBe("Changed my mind.");
  });

  it("deleting the post keeps the library's record too", async () => {
    const itemId = await addFilm(mira);
    const id = await share(mira, itemId);
    await mira.client.from("publications").delete().eq("id", id);
    expect(await seen(id)).toBeNull();
    const { data } = await mira.client.from("items").select("review").eq("id", itemId).single();
    expect(data?.review).toBe(REVIEW);
  });
});

describe("an account the moderators have limited", () => {
  it("still writes for itself, and what's public stays as it was", async () => {
    const sam = await onboardedUser("rev-sam", "Sam");
    try {
      const itemId = await addFilm(sam);
      const id = await share(sam, itemId);
      // As a moderator's decision would leave it. The row goes with the account.
      execFileSync("docker", [
        ...["exec", "supabase_db_keepsake", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1"],
        ...["-q", "-c"],
        `insert into public.moderation_restrictions (target_type, target_id, owner_id, level, reason, label)
         values ('profile', '${sam.id}', '${sam.id}', 'restricted', 'spam', 'Sam')`,
      ]);
      const { error } = await sam.client
        .from("items")
        .update({ review: "Only for me now" })
        .eq("id", itemId);
      expect(error).toBeNull();
      const { data } = await sam.client.from("items").select("review").eq("id", itemId).single();
      expect(data?.review).toBe("Only for me now");
      const post = await sam.client.from("publications").select("caption").eq("id", id).single();
      expect(post.data?.caption).toBe(REVIEW);
    } finally {
      await deleteUser(sam.id);
    }
  });
});

describe("someone else's picture in a post", () => {
  it("is shown with whose it is", async () => {
    const id = await share(mira, await addFilm(mira));
    const png = makePng();
    const add = async (values: Record<string, unknown>) => {
      const path = `${mira.id}/${id}/${randomUUID()}.png`;
      const up = await mira.client.storage
        .from("publication-media")
        .upload(path, png, { contentType: "image/png" });
      expect(up.error).toBeNull();
      const added = await mira.client
        .from("publication_media")
        .insert({
          publication_id: id,
          storage_path: path,
          mime_type: "image/png",
          byte_size: png.length,
          ...values,
        })
        .select("id")
        .single();
      if (added.error) await mira.client.storage.from("publication-media").remove([path]);
      return added;
    };
    expect((await add({ credit_url: "https://example.org/x" })).error?.code).toBe("23514");
    expect((await add({ credit: "W", credit_url: "javascript:alert(1)" })).error?.code).toBe(
      "23514",
    );
    const link = "https://en.wikipedia.org/wiki/Interstellar_(film)";
    expect((await add({ credit: "Wikipedia", credit_url: link })).error).toBeNull();
    expect(await seen(id)).toMatchObject({ cover_credit: "Wikipedia", cover_credit_url: link });
    const { data } = await mira.client
      .from("publication_media")
      .select("storage_path")
      .eq("publication_id", id);
    await mira.client.storage
      .from("publication-media")
      .remove((data ?? []).map((media) => media.storage_path));
  });
});

describe("saved from the internet, or added to the library", () => {
  it("is worked out for whatever doesn't say, and can't be changed later", async () => {
    const origin = async (values: Record<string, unknown>) => {
      const { data, error } = await mira.client
        .from("items")
        .insert({ title: `Origin ${tag}`, type: "note", ...values })
        .select("id, origin")
        .single();
      if (error) throw error;
      return data;
    };
    const url = `https://example.org/${tag}`;
    expect((await origin({ type: "note" })).origin).toBe("written");
    expect((await origin({ type: "article", original_url: url })).origin).toBe("link");
    expect((await origin({ type: "movie" })).origin).toBe("library");
    const recipe = await origin({ type: "recipe", original_url: `${url}/r` });
    expect(recipe.origin).toBe("link");
    const moved = await mira.client
      .from("items")
      .update({ origin: "library" } as never)
      .eq("id", recipe.id);
    expect(moved.error?.code).toBe("42501");
  });

  it("keeps the two apart: Saved leaves out what was only added by name", async () => {
    const found = async (scope: string | undefined) => {
      const { data, error } = await mira.client.rpc("search_library", {
        p_terms: [tag],
        p_limit: 100,
        ...(scope && { p_scope: scope }),
      });
      if (error) throw error;
      return JSON.stringify(data);
    };
    const { data } = await mira.client
      .from("items")
      .select("id, type, origin")
      .eq("title", `Origin ${tag}`);
    const id = (wanted: string) => data!.find((item) => item.type === wanted)!.id;
    const [everything, saved] = [await found(undefined), await found("saved")];
    for (const type of ["note", "article", "movie", "recipe"]) {
      expect(everything, type).toContain(id(type));
    }
    // A pasted recipe is both: something saved, and something to cook.
    for (const type of ["note", "article", "recipe"]) expect(saved, type).toContain(id(type));
    expect(saved).not.toContain(id("movie"));
  });
});

describe("Community for someone who follows nobody", () => {
  it("shows other people's posts, never their own, without repeating any", async () => {
    await share(mira, await addFilm(mira));
    const as_of = new Date().toISOString();
    const page = async (offset: number) => {
      const { data, error } = await noah.client.rpc("discover_recommendations", {
        p_sort: "community",
        p_as_of: as_of,
        p_limit: 5,
        p_offset: offset,
      });
      if (error) throw error;
      return data as { id: string; author_username: string }[];
    };
    const { data: follows } = await noah.client.from("follows").select("followed_id");
    expect(follows).toEqual([]);
    const [first, second] = [await page(0), await page(5)];
    expect(first.length).toBeGreaterThan(0);
    const ids = [...first, ...second].map((post) => post.id);
    expect(new Set(ids).size).toBe(ids.length);

    const own = await share(noah, await addFilm(noah));
    const again = [...(await page(0)), ...(await page(5))];
    expect(again.map((post) => post.id)).not.toContain(own);
    expect(again.map((post) => post.author_username)).not.toContain(noah.username);
  });
});
