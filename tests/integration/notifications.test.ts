import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, deleteUser, onboardedUser } from "./helpers";

/** Stage 16: notifications come only from real events, and stay private. */

type User = Awaited<ReturnType<typeof onboardedUser>>;
let owner: User;
let fan: User;
let guest: User;
let rec: string;

async function publish(title: string) {
  const { data, error } = await owner.client
    .from("publications")
    .insert({ type: "book", title })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function inbox(user: User) {
  const { data, error } = await user.client
    .from("own_notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw error;
  return data;
}
/** The bell's count. It's asked for alone, and along with whether anything else changed. */
async function unread(user: User) {
  const alone = Number((await user.client.rpc("unread_notifications")).data);
  const { data, error } = await user.client.rpc("whats_current").single();
  if (error) throw error;
  expect(Number(data.unread)).toBe(alone);
  return alone;
}
const like = (user: User, id = rec) =>
  user.client.from("recommendation_likes").insert({ publication_id: id });
const unlike = (user: User, id = rec) =>
  user.client.from("recommendation_likes").delete().eq("publication_id", id);
async function comment(user: User, body: string, id = rec) {
  const { data, error } = await user.client
    .from("recommendation_comments")
    .insert({ publication_id: id, body })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}
const clear = (user: User) => user.client.rpc("dismiss_notifications");

beforeAll(async () => {
  [owner, fan, guest] = await Promise.all([
    onboardedUser("not-owner", "Olive Owner"),
    onboardedUser("not-fan", "Fay Fan"),
    onboardedUser("not-guest", "Gus Guest"),
  ]);
  rec = await publish("The Long Walk");
});

afterAll(async () => {
  for (const user of [owner, fan, guest].filter(Boolean)) await deleteUser(user.id);
});

describe("events", () => {
  it("tell the right person about a follow, a like and a comment", async () => {
    await fan.client.from("follows").insert({ followed_id: owner.id });
    await like(fan);
    const commentId = await comment(fan, "Loved it");

    const rows = await inbox(owner);
    expect(rows.map((row) => row.kind).sort()).toEqual(["comment", "follow", "like"]);
    for (const row of rows) {
      expect(row).toMatchObject({
        actor_username: fan.username,
        actor_display_name: "Fay Fan",
        read_at: null,
      });
    }
    expect(rows.find((row) => row.kind === "comment")).toMatchObject({
      publication_id: rec,
      publication_title: "The Long Walk",
      comment_id: commentId,
      comment_excerpt: "Loved it",
    });
    expect(await unread(owner)).toBe(3);
    expect(await inbox(fan)).toEqual([]);
  });

  it("never tell you about yourself", async () => {
    await clear(owner);
    await like(owner);
    await comment(owner, "Thanks all");
    expect(await inbox(owner)).toEqual([]);
  });

  it("tell earlier commenters once until they've looked", async () => {
    const [first] = await inbox(fan);
    expect(first).toMatchObject({ kind: "discussion", actor_username: owner.username });
    await comment(guest, "Me too");
    await comment(guest, "Really");
    expect((await inbox(fan)).filter((row) => row.kind === "discussion")).toHaveLength(1);
    // The owner hears about every comment, and only as the owner.
    expect((await inbox(owner)).map((row) => row.kind)).toEqual(["comment", "comment"]);

    await fan.client.rpc("mark_notifications_read");
    await comment(guest, "Again");
    expect(await inbox(fan)).toHaveLength(2);
    expect(await unread(fan)).toBe(1);
  });

  it("don't repeat when an action is repeated or undone and redone", async () => {
    await clear(owner);
    const second = await publish("Second Book");
    await Promise.all([like(fan, second), like(fan, second)]);
    expect(await inbox(owner)).toHaveLength(1);

    await unlike(fan, second);
    expect(await inbox(owner)).toEqual([]);
    expect(await unread(owner)).toBe(0);

    await like(fan, second);
    const [again] = await inbox(owner);
    await owner.client.rpc("mark_notifications_read", { p_ids: [again.id!] });
    await unlike(fan, second);
    await like(fan, second);
    const rows = await inbox(owner);
    expect(rows).toHaveLength(1);
    expect(rows[0].read_at).not.toBeNull();

    // Cleared stays cleared.
    await clear(owner);
    await unlike(fan, second);
    await like(fan, second);
    expect(await inbox(owner)).toEqual([]);
  });

  it("respect preferences from then on, and keep what's there", async () => {
    await like(guest);
    expect(await inbox(owner)).toHaveLength(1);
    const { error } = await owner.client
      .from("user_preferences")
      .insert({ notify_likes: false, notify_followers: false });
    expect(error).toBeNull();
    const third = await publish("Third Book");
    await like(guest, third);
    await guest.client.from("follows").insert({ followed_id: owner.id });
    expect(await inbox(owner)).toHaveLength(1);
    await comment(guest, "Still counts", third);
    expect((await inbox(owner)).map((row) => row.kind)).toEqual(["comment", "like"]);

    await owner.client
      .from("user_preferences")
      .update({ notify_comments: false })
      .eq("user_id", owner.id);
    await comment(fan, "Quiet now", third);
    expect(await inbox(owner)).toHaveLength(2);
    await owner.client
      .from("user_preferences")
      .update({ notify_likes: true, notify_followers: true, notify_comments: true })
      .eq("user_id", owner.id);
  });
});

describe("reading and clearing", () => {
  it("marks one, then everything up to a moment", async () => {
    await clear(owner);
    const fourth = await publish("Fourth Book");
    await like(fan, fourth);
    await like(guest, fourth);
    const [newest, oldest] = await inbox(owner);
    const one = await owner.client.rpc("mark_notifications_read", { p_ids: [oldest.id!] });
    expect(Number(one.data)).toBe(1);

    await comment(fan, "Arrived later", fourth);
    const upTo = await owner.client.rpc("mark_notifications_read", {
      p_until: newest.created_at!,
    });
    expect(Number(upTo.data)).toBe(1);
    expect((await inbox(owner)).filter((row) => !row.read_at).map((row) => row.kind)).toEqual([
      "comment",
    ]);
    expect(Number((await owner.client.rpc("mark_notifications_read")).data)).toBe(0);
  });

  it("clears one, then all", async () => {
    const before = await inbox(owner);
    await owner.client.rpc("dismiss_notifications", { p_ids: [before[0].id!] });
    expect((await inbox(owner)).map((row) => row.id)).toEqual(before.slice(1).map((r) => r.id));
    await clear(owner);
    expect(await inbox(owner)).toEqual([]);
  });
});

describe("unavailable content", () => {
  it("leaves the list with its content, and the count agrees", async () => {
    const fifth = await publish("Fifth Book");
    await like(fan, fifth);
    const commentId = await comment(fan, "Short-lived", fifth);
    expect(await unread(owner)).toBe(2);

    await owner.client.from("publications").update({ status: "unpublished" }).eq("id", fifth);
    expect(await inbox(owner)).toEqual([]);
    expect(await unread(owner)).toBe(0);
    await owner.client.from("publications").update({ status: "published" }).eq("id", fifth);
    expect(await unread(owner)).toBe(2);

    await fan.client.from("recommendation_comments").delete().eq("id", commentId);
    expect((await inbox(owner)).map((row) => row.kind)).toEqual(["like"]);
    await owner.client.from("publications").delete().eq("id", fifth);
    expect(await inbox(owner)).toEqual([]);
  });

  it("hides people you've blocked, and brings them back with an unblock", async () => {
    const sixth = await publish("Sixth Book");
    await like(fan, sixth);
    await like(guest, sixth);
    await owner.client.rpc("set_user_blocked", { p_username: fan.username, p_blocked: true });
    expect((await inbox(owner)).map((row) => row.actor_username)).toEqual([guest.username]);
    expect(await unread(owner)).toBe(1);
    await owner.client.rpc("set_user_blocked", { p_username: fan.username, p_blocked: false });
    expect(await unread(owner)).toBe(2);
  });

  it("goes with a deleted account", async () => {
    const temp = await onboardedUser("not-temp", "Temp");
    await clear(owner);
    await temp.client.from("follows").insert({ followed_id: owner.id });
    expect(await inbox(owner)).toHaveLength(1);
    await deleteUser(temp.id);
    expect(await inbox(owner)).toEqual([]);
  });
});

describe("privacy", () => {
  it("keeps notifications to their recipient, and out of clients' hands", async () => {
    await like(fan, await publish("Seventh Book"));
    const [mine] = await inbox(owner);
    expect((await inbox(guest)).map((row) => row.id)).not.toContain(mine.id);

    await guest.client.rpc("mark_notifications_read", { p_ids: [mine.id!] });
    await guest.client.rpc("dismiss_notifications", { p_ids: [mine.id!] });
    const [still] = await inbox(owner);
    expect(still).toMatchObject({ id: mine.id, read_at: null });

    for (const client of [guest.client, owner.client, anonClient()]) {
      expect((await client.from("notifications").select("*")).error?.code).toBe("42501");
      const forged = await client
        .from("notifications")
        .insert({ recipient_id: owner.id, kind: "follow", actor_id: guest.id });
      expect(forged.error?.code).toBe("42501");
    }
    expect((await anonClient().from("own_notifications").select("*")).error?.code).toBe("42501");
    expect((await anonClient().rpc("mark_notifications_read")).error).not.toBeNull();
  });

  it("contains nothing private", async () => {
    const text = JSON.stringify(await inbox(owner));
    for (const user of [owner, fan, guest]) expect(text).not.toContain(user.email);
    expect(text).not.toContain(fan.id);
  });

  it("only has rows for events that happened", async () => {
    const { data } = await adminClient()
      .from("notifications")
      .select("kind, actor_id, recipient_id")
      .eq("recipient_id", owner.id);
    expect(data!.every((row) => row.actor_id !== row.recipient_id)).toBe(true);
  });
});
