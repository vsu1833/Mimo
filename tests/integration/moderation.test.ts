import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  anonClient,
  deleteUser,
  forgetModeration,
  onboardedUser,
  type Client,
} from "./helpers";

/**
 * Stage 16: reports, administrators, moderation and the audit trail against
 * the local database as real users.
 */

type User = Awaited<ReturnType<typeof onboardedUser>>;
let mod: User;
let author: User;
let reader: User;
let other: User;
let itemId: string;
let rec: string;
let guide: { id: string; slug: string };
let map: { id: string; slug: string };
let commentId: string;
const PRIVATE_NOTE = "secret-note-moderation-77c1: the alarm code is on the fridge";
const DETAILS = "reporter-details-93bd";

const report = (
  user: { client: Client },
  type: string,
  id: string,
  reason = "spam",
  details?: string,
) =>
  user.client.rpc("submit_report", {
    p_type: type,
    p_id: id,
    p_reason: reason,
    p_details: details,
  });
const moderate = (
  type: string,
  id: string,
  level: string,
  from: string,
  extra: { p_report?: string; p_message?: string; p_note?: string } = {},
  user: User = mod,
) =>
  user.client.rpc("moderate_target", {
    p_type: type,
    p_id: id,
    p_level: level,
    p_from: from,
    p_reason: "spam",
    ...extra,
  });
async function latestReport(type: string, id: string) {
  const { data, error } = await mod.client.rpc("moderation_queue", {
    p_status: "all",
    p_type: type,
    p_sort: "newest",
    p_limit: 100,
  });
  if (error) throw error;
  return data.find((row) => row.target_id === id)!;
}

beforeAll(async () => {
  [mod, author, reader, other] = await Promise.all([
    onboardedUser("mod-admin", "Mo Moderator"),
    onboardedUser("mod-author", "Ada Author"),
    onboardedUser("mod-reader", "Ray Reader"),
    onboardedUser("mod-other", "Otis Other"),
  ]);
  const { error } = await adminClient().from("administrators").insert({ user_id: mod.id });
  if (error) throw error;

  const { data: item, error: itemError } = await author.client
    .from("items")
    .insert({ type: "place", title: "Private name", notes: PRIVATE_NOTE })
    .select("id")
    .single();
  if (itemError) throw itemError;
  itemId = item.id;
  const { data: publication, error: recError } = await author.client
    .from("publications")
    .insert({ type: "place", title: "Dodgy Diner", caption: "Best in town", item_id: itemId })
    .select("id")
    .single();
  if (recError) throw recError;
  rec = publication.id;

  const { data: guideRow, error: guideError } = await author.client
    .from("collections")
    .insert({ name: "Dodgy guide", visibility: "public" })
    .select("id, slug")
    .single();
  if (guideError) throw guideError;
  guide = guideRow;
  const saved = await author.client.rpc("save_guide", {
    p_guide_id: guide.id,
    p_revision: 1,
    p_title: "Dodgy guide",
    p_description: "Where not to go",
    p_sections: [],
    p_entries: [{ id: crypto.randomUUID(), publication_id: rec, section_id: null, note: null }],
  });
  if (saved.error) throw saved.error;
  const { data: mapRow, error: mapError } = await author.client
    .from("community_maps")
    .insert({ title: "Dodgy map", category: "food" })
    .select("id, slug")
    .single();
  if (mapError) throw mapError;
  map = mapRow;
  const savedMap = await author.client.rpc("save_map", {
    p_map_id: map.id,
    p_revision: 1,
    p_title: "Dodgy map",
    p_description: "",
    p_category: "food",
    p_destination: "",
    p_groups: [],
    p_entries: [{ id: crypto.randomUUID(), publication_id: rec, group_id: null, note: null }],
  });
  if (savedMap.error) throw savedMap.error;
  const { error: liveError } = await author.client
    .from("community_maps")
    .update({ status: "published" })
    .eq("id", map.id);
  if (liveError) throw liveError;
  const { data: comment, error: commentError } = await author.client
    .from("recommendation_comments")
    .insert({ publication_id: rec, body: "Everyone here is awful" })
    .select("id")
    .single();
  if (commentError) throw commentError;
  commentId = comment.id;
});

afterAll(async () => {
  const users = [author, reader, other, mod].filter(Boolean);
  await forgetModeration(users.map((user) => user.id));
  for (const user of users) await deleteUser(user.id);
});

describe("reporting", () => {
  it("works for everything public", async () => {
    for (const [type, id] of [
      ["recommendation", rec],
      ["comment", commentId],
      ["collection", guide.id],
      ["map", map.id],
      ["profile", author.id],
    ] as const) {
      const { data, error } = await report(reader, type, id, "harassment", ` ${DETAILS} `);
      expect(error).toBeNull();
      expect(data).toBe("created");
    }
  });

  it("counts a repeat as the same report, even at the same moment", async () => {
    const again = await Promise.all([
      report(other, "map", map.id),
      report(other, "map", map.id),
      report(other, "map", map.id, "hate"),
    ]);
    expect(again.map((result) => result.data).sort()).toEqual([
      "created",
      "duplicate",
      "duplicate",
    ]);
  });

  it("rejects what doesn't make sense", async () => {
    expect((await report(author, "map", map.id)).error?.code).toBe("22023");
    expect((await report(reader, "map", reader.id)).error?.code).toBe("P0002");
    expect((await report(reader, "item", itemId)).error?.code).toBe("P0002");
    expect((await report(other, "comment", commentId, "boring")).error?.code).toBe("23514");
    expect((await report(other, "comment", commentId, "other")).error?.code).toBe("23514");
    expect((await report(other, "comment", commentId, "spam", "x".repeat(1001))).error?.code).toBe(
      "23514",
    );
    expect((await report({ client: anonClient() }, "map", map.id)).error).not.toBeNull();
  });

  it("shows people only their own reports, without the outcome", async () => {
    const { data } = await reader.client.from("own_reports").select("*");
    expect(data).toHaveLength(5);
    expect(data!.every((row) => row.status === "pending" && row.details === DETAILS)).toBe(true);
    expect((await other.client.from("own_reports").select("*")).data).toHaveLength(1);
    expect((await author.client.from("own_reports").select("*")).data).toEqual([]);
    for (const client of [reader.client, author.client, mod.client, anonClient()]) {
      expect((await client.from("reports").select("*")).error?.code).toBe("42501");
    }
    const forged = await reader.client
      .from("reports")
      .update({ status: "resolved" })
      .neq("id", rec);
    expect(forged.error?.code).toBe("42501");
  });

  it("limits how many someone can send", async () => {
    const spammer = await onboardedUser("mod-spammer", "Spam");
    try {
      // The other four aren't available to report twice, so make plenty.
      const { data: many, error } = await author.client
        .from("publications")
        .insert(Array.from({ length: 11 }, (_, i) => ({ type: "book", title: `Extra ${i}` })))
        .select("id");
      if (error) throw error;
      const results = [];
      for (const { id } of many) results.push(await report(spammer, "recommendation", id));
      expect(results.slice(0, 10).every((result) => result.data === "created")).toBe(true);
      expect(results[10].error?.code).toBe("PT429");
      await author.client
        .from("publications")
        .delete()
        .in(
          "id",
          many.map((row) => row.id),
        );
    } finally {
      await forgetModeration([spammer.id]);
      await deleteUser(spammer.id);
    }
  });
});

describe("authorization", () => {
  it("comes only from the administrators list, which nobody can write", async () => {
    expect((await mod.client.rpc("is_administrator")).data).toBe(true);
    for (const user of [author, reader]) {
      expect((await user.client.rpc("is_administrator")).data).toBe(false);
      const grant = await user.client.from("administrators").insert({ user_id: user.id });
      expect(grant.error?.code).toBe("42501");
      expect((await user.client.from("administrators").select("*")).error?.code).toBe("42501");
    }
    // Administrators can't appoint anyone either, and metadata means nothing.
    expect(
      (await mod.client.from("administrators").insert({ user_id: reader.id })).error?.code,
    ).toBe("42501");
    await reader.client.auth.updateUser({ data: { role: "admin", is_administrator: true } });
    expect((await reader.client.rpc("is_administrator")).data).toBe(false);
  });

  it("refuses every moderation function to everyone else", async () => {
    const { id } = await latestReport("map", map.id);
    for (const client of [reader.client, author.client, anonClient()]) {
      const results = await Promise.all([
        client.rpc("moderation_queue"),
        client.rpc("moderation_report", { p_id: id }),
        client.rpc("moderation_reviews"),
        client.rpc("moderation_history"),
        client.rpc("moderation_counts"),
        client.rpc("moderate_report", { p_id: id, p_status: "dismissed" }),
        client.rpc("moderate_target", {
          p_type: "map",
          p_id: map.id,
          p_level: "removed",
          p_from: "published",
          p_reason: "spam",
        }),
        client.rpc("decline_review", { p_type: "map", p_id: map.id }),
      ]);
      expect(results.map((result) => result.error?.code)).toEqual(Array(8).fill("42501"));
    }
    for (const table of ["moderation_actions", "moderation_restrictions"] as const) {
      for (const client of [reader.client, mod.client]) {
        expect((await client.from(table).select("*")).error?.code).toBe("42501");
        expect((await client.from(table).delete().neq("target_id", rec)).error?.code).toBe("42501");
      }
    }
  });
});

describe("the queue", () => {
  it("filters, sorts, and never says who reported", async () => {
    const queue = async (args: Parameters<Client["rpc"]>[1]) => {
      const { data, error } = await mod.client.rpc("moderation_queue", {
        p_limit: 100,
        ...(args as object),
      });
      if (error) throw error;
      return data;
    };
    const maps = (await queue({ p_type: "map" })).filter((row) => row.target_id === map.id);
    expect(maps).toHaveLength(2);
    expect(maps[0].open_reports).toBe(2);
    const priorities = (await queue({})).map((row) => row.priority);
    expect(priorities).toEqual([...priorities].sort((a, b) => b - a));
    const newest = (await queue({ p_sort: "newest" })).map((row) => row.created_at);
    expect(newest).toEqual([...newest].sort().reverse());
    expect((await queue({ p_reason: "copyright", p_type: "map" })).length).toBe(0);

    const { data: details } = await mod.client.rpc("moderation_report", { p_id: maps[0].id });
    const text = JSON.stringify([maps, details]);
    for (const user of [reader, other]) {
      for (const identity of [user.id, user.username, user.email]) {
        expect(text).not.toContain(identity);
      }
    }
  });

  it("doesn't show administrators reports about themselves", async () => {
    expect((await report(reader, "profile", mod.id)).data).toBe("created");
    const { data } = await adminClient()
      .from("reports")
      .select("id")
      .eq("target_id", mod.id)
      .single();
    const { data: queue } = await mod.client.rpc("moderation_queue", { p_limit: 100 });
    expect(queue!.map((row) => row.id)).not.toContain(data!.id);
    const opened = await mod.client.rpc("moderation_report", { p_id: data!.id });
    expect(opened.error?.code).toBe("P0002");
    const dismissed = await mod.client.rpc("moderate_report", {
      p_id: data!.id,
      p_status: "dismissed",
    });
    expect(dismissed.error?.code).toBe("P0002");
  });

  it("moves along with internal notes the reporter never sees", async () => {
    const { id } = await latestReport("comment", commentId);
    const start = await mod.client.rpc("moderate_report", {
      p_id: id,
      p_status: "under_review",
      p_note: "internal-note-5512",
    });
    expect(start.error).toBeNull();
    const again = await mod.client.rpc("moderate_report", { p_id: id, p_status: "under_review" });
    expect(again.error?.code).toBe("PT409");
    await mod.client.rpc("moderate_report", { p_id: id, p_status: "dismissed" });

    const { data } = await reader.client.from("own_reports").select("*").eq("id", id).single();
    expect(data!.status).toBe("reviewed");
    expect(JSON.stringify(data)).not.toContain("internal-note");
    const { data: details } = await mod.client.rpc("moderation_report", { p_id: id });
    const history = (details as { history: { action: string; note: string | null }[] }).history;
    expect(history.map((entry) => entry.action)).toEqual([
      "report_dismissed",
      "report_under_review",
    ]);
    expect(history[1].note).toBe("internal-note-5512");
  });
});

describe("restricting content", () => {
  const seen = async (client: Client = anonClient()) => {
    const [r, g, m, c, listed, guides, maps] = await Promise.all([
      client.from("public_recommendations").select("id").eq("id", rec),
      client.from("public_guides").select("id").eq("id", guide.id),
      client.from("public_maps").select("id").eq("id", map.id),
      client.from("public_comments").select("id").eq("id", commentId),
      client.rpc("discover_recommendations", { p_query: "Dodgy Diner" }),
      client.rpc("discover_guides", { p_query: "Dodgy guide" }),
      client.rpc("discover_maps", { p_limit: 60 }),
    ]);
    return {
      recommendation: r.data!.length,
      guide: g.data!.length,
      map: m.data!.length,
      comment: c.data!.length,
      listed: listed.data!.filter((row) => row.id === rec).length,
      guides: guides.data!.filter((row) => row.id === guide.id).length,
      maps: maps.data!.filter((row) => row.id === map.id).length,
    };
  };

  it("takes a comment out of view and out of the count, and puts it back", async () => {
    expect((await seen()).comment).toBe(1);
    expect((await moderate("comment", commentId, "removed", "visible")).data).toBe("removed");
    expect((await seen()).comment).toBe(0);
    const count = async () =>
      Number(
        (
          await anonClient()
            .from("public_recommendations")
            .select("comment_count")
            .eq("id", rec)
            .single()
        ).data!.comment_count,
      );
    expect(await count()).toBe(0);
    expect((await moderate("comment", commentId, "none", "removed")).data).toBe("visible");
    expect(await count()).toBe(1);
  });

  it("hides collections and maps everywhere, and the owner can't put them back", async () => {
    const { id: reportId } = await latestReport("map", map.id);
    const held = await moderate("map", map.id, "under_review", "published", {
      p_report: reportId,
    });
    expect(held.data).toBe("under_review");
    expect((await latestReport("map", map.id)).status).toBe("under_review");
    expect((await moderate("collection", guide.id, "removed", "published")).data).toBe("removed");
    expect(await seen()).toMatchObject({ guide: 0, map: 0, guides: 0, maps: 0, recommendation: 1 });
    const attempts = await Promise.all([
      author.client.from("collections").update({ visibility: "public" }).eq("id", guide.id),
      author.client.from("community_maps").update({ status: "published" }).eq("id", map.id),
    ]);
    for (const { error } of attempts) {
      expect(error).toMatchObject({ code: "23514", hint: "moderated" });
    }
    // Still the owner's to see.
    expect(
      (await author.client.from("collections").select("visibility").eq("id", guide.id)).data,
    ).toHaveLength(1);
    expect((await author.client.from("own_maps").select("id").eq("id", map.id)).data).toHaveLength(
      1,
    );
  });

  it("notices when someone else decided first", async () => {
    const stale = await moderate("map", map.id, "removed", "published");
    expect(stale.error?.code).toBe("PT409");
    const race = await Promise.all([
      moderate("map", map.id, "removed", "under_review"),
      moderate("map", map.id, "none", "under_review"),
    ]);
    expect(race.filter((result) => result.error?.code === "PT409")).toHaveLength(1);
    expect(race.filter((result) => result.error === null)).toHaveLength(1);
    if (race[0].error) {
      await moderate("map", map.id, "removed", "published");
    }
  });

  it("closes every open report about it with the decision", async () => {
    await moderate("map", map.id, "none", "removed");
    const { id } = await latestReport("map", map.id);
    await moderate("map", map.id, "removed", "published", { p_report: id });
    const { data } = await adminClient().from("reports").select("status").eq("target_id", map.id);
    expect(data!.map((row) => row.status)).toEqual(["resolved", "resolved"]);
  });

  it("removes a recommendation from everything that contains it, keeping its date", async () => {
    await moderate("collection", guide.id, "none", "removed");
    await moderate("map", map.id, "none", "removed");
    const date = async () =>
      (await author.client.from("publications").select("published_at").eq("id", rec).single()).data!
        .published_at;
    const before = await date();
    await moderate("recommendation", rec, "removed", "published", {
      p_message: "This place doesn't exist.",
      p_note: "internal-note-8841",
    });
    expect(await seen()).toEqual({
      recommendation: 0,
      guide: 1,
      map: 1,
      comment: 0,
      listed: 0,
      guides: 0,
      maps: 0,
    });
    const { error } = await author.client
      .from("publications")
      .update({ status: "published" })
      .eq("id", rec);
    expect(error).toMatchObject({ code: "23514", hint: "moderated" });
    // The owner can still correct it before asking for a review.
    const edit = await author.client
      .from("publications")
      .update({ caption: "Fixed" })
      .eq("id", rec);
    expect(edit.error).toBeNull();
    expect(await date()).toBe(before);
  });

  it("explains it to the owner, who can ask once for another look", async () => {
    const { data } = await author.client.from("own_restrictions").select("*");
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({
      target_type: "recommendation",
      level: "removed",
      reason: "spam",
      message: "This place doesn't exist.",
      label: "Dodgy Diner",
      appeal_status: null,
    });
    expect(JSON.stringify(data)).not.toContain("internal-note");
    expect((await reader.client.from("own_restrictions").select("*")).data).toEqual([]);
    const { data: inbox } = await author.client
      .from("own_notifications")
      .select("kind, actor_username, detail")
      .eq("kind", "moderation")
      .order("created_at", { ascending: false })
      .limit(1);
    expect(inbox![0]).toMatchObject({
      actor_username: null,
      detail: { event: "removed", target_type: "recommendation", label: "Dodgy Diner" },
    });

    const ask = (user: User) =>
      user.client.rpc("request_review", {
        p_type: "recommendation",
        p_id: rec,
        p_message: "It moved next door",
      });
    expect((await ask(reader)).error?.code).toBe("P0002");
    expect((await ask(author)).error).toBeNull();
    expect((await ask(author)).error?.code).toBe("P0002");
    const { data: reviews } = await mod.client.rpc("moderation_reviews", { p_limit: 100 });
    expect(reviews!.find((row) => row.target_id === rec)).toMatchObject({
      appeal_message: "It moved next door",
      owner_username: author.username,
    });

    expect(
      (await mod.client.rpc("decline_review", { p_type: "recommendation", p_id: rec })).error,
    ).toBeNull();
    expect((await ask(author)).error?.code).toBe("P0002");
  });

  it("comes back as it was when lifted, with its original date", async () => {
    const { data: before } = await author.client
      .from("publications")
      .select("published_at")
      .eq("id", rec)
      .single();
    expect((await moderate("recommendation", rec, "none", "removed")).data).toBe("published");
    const { data: after } = await author.client
      .from("publications")
      .select("published_at, status")
      .eq("id", rec)
      .single();
    expect(after).toEqual({ status: "published", published_at: before!.published_at });
    expect(await seen()).toMatchObject({ recommendation: 1, listed: 1, guides: 1, maps: 1 });
  });

  it("leaves what its owner had already taken down private", async () => {
    const { data } = await author.client
      .from("publications")
      .insert({ type: "book", title: "Unshared", status: "unpublished" })
      .select("id")
      .single();
    const { error } = await moderate("recommendation", data!.id, "removed", "unpublished");
    expect(error?.code).toBe("P0002");
    expect((await report(reader, "recommendation", data!.id)).error?.code).toBe("P0002");
  });
});

describe("restricting accounts", () => {
  it("stops taking part, and nothing else", async () => {
    expect((await moderate("profile", author.id, "restricted", "active")).data).toBe("restricted");
    const { data: theirs } = await reader.client
      .from("publications")
      .insert({ type: "book", title: "Reader's book" })
      .select("id")
      .single();
    const refused = await Promise.all([
      author.client.from("follows").insert({ followed_id: reader.id }),
      author.client.from("recommendation_likes").insert({ publication_id: theirs!.id }),
      author.client
        .from("recommendation_comments")
        .insert({ publication_id: theirs!.id, body: "hi" }),
      author.client.from("publications").insert({ type: "book", title: "New" }),
      author.client.from("publications").update({ title: "Edited" }).eq("id", rec),
    ]);
    expect(refused.map((result) => result.error?.code)).toEqual([
      "42501",
      "42501",
      "42501",
      "23514",
      "23514",
    ]);
    // What was public stays; their library and their own controls work.
    const { data } = await anonClient().from("public_recommendations").select("id").eq("id", rec);
    expect(data).toHaveLength(1);
    expect(
      (await author.client.from("items").insert({ type: "note", title: "Mine", notes: "ok" }))
        .error,
    ).toBeNull();
    expect(
      (await author.client.from("publications").update({ item_id: null }).eq("id", rec)).error,
    ).not.toMatchObject({ code: "23514" });
  });

  it("hides a suspended account everywhere, and lifting it brings it all back", async () => {
    expect((await moderate("profile", author.id, "suspended", "restricted")).data).toBe(
      "suspended",
    );
    for (const client of [anonClient(), reader.client]) {
      const [profile, r, g, m, people] = await Promise.all([
        client.from("profiles").select("id").eq("id", author.id),
        client.from("public_recommendations").select("id").eq("id", rec),
        client.from("public_guides").select("id").eq("id", guide.id),
        client.from("public_maps").select("id").eq("id", map.id),
        client.rpc("discover_profiles", { p_query: author.username }),
      ]);
      for (const result of [profile, r, g, m, people]) expect(result.data).toEqual([]);
    }
    // They can still use the app.
    const own = await author.client.from("profiles").select("id").eq("id", author.id);
    expect(own.data).toHaveLength(1);
    expect((await author.client.from("items").select("id").eq("id", itemId)).data).toHaveLength(1);

    expect((await moderate("profile", author.id, "none", "suspended")).data).toBe("active");
    const back = await anonClient().from("public_recommendations").select("id").eq("id", rec);
    expect(back.data).toHaveLength(1);
    expect(
      (await author.client.from("follows").insert({ followed_id: reader.id })).error,
    ).toBeNull();
  });

  it("doesn't let administrators act on themselves or each other", async () => {
    expect((await moderate("profile", mod.id, "restricted", "active")).error?.code).toBe("42501");
    await adminClient().from("administrators").insert({ user_id: other.id });
    expect((await moderate("profile", other.id, "suspended", "active")).error?.code).toBe("42501");
    await adminClient().from("administrators").delete().eq("user_id", other.id);
    expect((await other.client.rpc("moderation_queue")).error?.code).toBe("42501");
  });
});

describe("audit trail and private data", () => {
  it("records who, what, why and both states", async () => {
    const { data, error } = await mod.client.rpc("moderation_history", { p_limit: 100 });
    expect(error).toBeNull();
    const removed = data!.find((row) => row.action === "removed" && row.target_id === rec);
    expect(removed).toMatchObject({
      administrator_username: mod.username,
      target_type: "recommendation",
      target_label: "Dodgy Diner",
      target_owner_id: author.id,
      reason: "spam",
      note: "internal-note-8841",
      previous_state: "published",
      new_state: "removed",
    });
    expect(data!.some((row) => row.action === "review_declined")).toBe(true);
    // Refused attempts leave no trace of having happened.
    expect(data!.some((row) => row.target_id === mod.id)).toBe(false);
  });

  it("can't be rewritten, not even with the service key", async () => {
    const service = adminClient();
    expect(
      (await service.from("moderation_actions").update({ note: "nothing" }).gt("id", 0)).error
        ?.code,
    ).toBe("42501");
    expect((await service.from("moderation_actions").delete().gt("id", 0)).error?.code).toBe(
      "42501",
    );
  });

  it("never reached the saved item", async () => {
    const { data } = await author.client
      .from("items")
      .select("title, notes, deleted_at")
      .eq("id", itemId)
      .single();
    expect(data).toEqual({ title: "Private name", notes: PRIVATE_NOTE, deleted_at: null });
    const { id } = await latestReport("recommendation", rec);
    const [queue, details, history] = await Promise.all([
      mod.client.rpc("moderation_queue", { p_status: "all", p_limit: 100 }),
      mod.client.rpc("moderation_report", { p_id: id }),
      mod.client.rpc("moderation_history", { p_limit: 100 }),
    ]);
    const text = JSON.stringify([queue.data, details.data, history.data]);
    for (const secret of [PRIVATE_NOTE, "Private name", author.email, reader.email]) {
      expect(text).not.toContain(secret);
    }
    expect((await mod.client.from("items").select("id").eq("id", itemId)).data).toEqual([]);
  });
});
