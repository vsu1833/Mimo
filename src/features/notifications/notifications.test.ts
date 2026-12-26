import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatRelative } from "@/lib/format";
import { badgeText, toNotification, type Notification, type NotificationRow } from "./types";

vi.mock("@/lib/env", () => ({
  getSupabaseConfig: () => ({ url: "http://127.0.0.1:54321", publishableKey: "key" }),
}));
const actions = vi.hoisted(() => ({ markRead: vi.fn(), dismiss: vi.fn() }));
vi.mock("./actions", () => actions);

const row = (values: Partial<NotificationRow>): NotificationRow => ({
  id: "n1",
  kind: "follow",
  created_at: "2026-12-23T10:00:00.123456+00:00",
  read_at: null,
  actor_username: "bob",
  actor_display_name: "Bob",
  actor_avatar_path: null,
  publication_id: null,
  publication_title: null,
  publication_is_own: null,
  comment_id: null,
  comment_excerpt: null,
  detail: null,
  ...values,
});

describe("toNotification", () => {
  it("links each kind to what it's about", () => {
    expect(toNotification(row({}))).toMatchObject({ href: "/u/bob", read: false });
    const about = { publication_id: "p1", publication_title: "Café" };
    expect(toNotification(row({ kind: "like", ...about }))).toMatchObject({
      href: "/p/p1",
      text: "liked",
      subject: "Café",
    });
    const comment = { ...about, comment_id: "c1", comment_excerpt: " So\n good " };
    expect(toNotification(row({ kind: "comment", ...comment }))).toMatchObject({
      href: "/p/p1#comment-c1",
      text: "commented on",
      excerpt: "So good",
    });
    expect(toNotification(row({ kind: "discussion", ...comment }))?.text).toBe("also commented on");
  });

  it("explains moderators' decisions without naming anyone", () => {
    const nobody = { actor_username: null, actor_display_name: null };
    const removed = toNotification(
      row({
        kind: "moderation",
        ...nobody,
        detail: { event: "removed", target_type: "map", label: "Goa" },
      }),
    );
    expect(removed).toMatchObject({
      actor: null,
      text: "Your map was taken down by moderators.",
      subject: "Goa",
      href: "/settings#restrictions",
    });
    const account = toNotification(
      row({
        kind: "moderation",
        ...nobody,
        detail: { event: "suspended", target_type: "profile" },
      }),
    );
    expect(account?.text).toContain("Your account is suspended");
  });

  it("skips what it can't show properly", () => {
    expect(toNotification(row({ kind: "wave" }))).toBeNull();
    expect(toNotification(row({ actor_username: null }))).toBeNull();
    expect(toNotification(row({ kind: "like" }))).toBeNull();
    expect(toNotification(row({ kind: "moderation", detail: { event: "??" } }))).toBeNull();
  });
});

describe("badge and times", () => {
  it("shows a short count, or nothing", () => {
    expect([0, 1, 99, 100].map(badgeText)).toEqual([null, "1", "99", "99+"]);
  });

  it("writes relative times", () => {
    const now = Date.parse("2026-12-23T12:00:00Z");
    const at = (iso: string) => formatRelative(iso, now);
    expect(at("2026-12-23T11:59:30Z")).toBe("just now");
    expect(at("2026-12-23T12:00:30Z")).toBe("just now");
    expect(at("2026-12-23T11:55:00Z")).toBe("5 min ago");
    expect(at("2026-12-23T09:00:00Z")).toBe("3 hr ago");
    expect(at("2026-12-22T09:00:00Z")).toBe("1 day ago");
    expect(at("2026-12-01T09:00:00Z")).toBe("Dec 1");
    expect(at("2025-12-01T09:00:00Z")).toBe("Dec 1, 2025");
  });
});

describe("shared state", () => {
  const list = [3, 2, 1].map(
    (n) =>
      ({
        ...toNotification(row({ id: `n${n}` })),
        createdAt: `2026-12-23T10:0${n}:00+00:00`,
      }) as Notification,
  );

  beforeEach(async () => {
    vi.resetModules();
    actions.markRead.mockReset();
    actions.dismiss.mockReset();
  });

  async function setup() {
    const store = await import("./store");
    store.setUnread(3);
    return store;
  }

  it("applies reading and clearing to any loaded list", async () => {
    const { applyState } = await setup();
    const state = {
      unread: 1,
      read: new Set(["n1"]),
      cleared: new Set(["n2"]),
      readUntil: 0,
      clearedUntil: 0,
    };
    expect(applyState(list, state).map((n) => [n.id, n.read])).toEqual([
      ["n3", false],
      ["n1", true],
    ]);
    const until = Date.parse(list[1].createdAt);
    expect(applyState(list, { ...state, cleared: new Set(), readUntil: until })[0].read).toBe(
      false,
    );
    expect(applyState(list, { ...state, clearedUntil: until }).map((n) => n.id)).toEqual(["n3"]);
  });

  it("asks for exactly what was on screen", async () => {
    const store = await setup();
    actions.markRead.mockResolvedValue({ ok: true, unread: 0 });
    actions.dismiss.mockResolvedValue({ ok: true, unread: 0 });
    expect(await store.readOne(list[0])).toBeNull();
    expect(actions.markRead).toHaveBeenLastCalledWith({ ids: ["n3"] });
    expect(await store.readAll(list[0].createdAt)).toBeNull();
    expect(actions.markRead).toHaveBeenLastCalledWith({ until: list[0].createdAt });
    expect(await store.clearAll(list[0].createdAt)).toBeNull();
    expect(actions.dismiss).toHaveBeenLastCalledWith({ until: list[0].createdAt });
    // Already read: nothing to send.
    actions.markRead.mockClear();
    await store.readOne({ ...list[0], read: true });
    expect(actions.markRead).not.toHaveBeenCalled();
  });

  it("reports failures", async () => {
    const store = await setup();
    actions.dismiss.mockResolvedValue({ ok: false, error: "No" });
    expect(await store.clearOne(list[0])).toBe("No");
    actions.markRead.mockRejectedValue(new Error("offline"));
    expect(await store.readAll(list[0].createdAt)).toContain("connection");
  });

  it("takes back only the change that failed", async () => {
    const store = await setup();
    let refuse!: (result: { ok: false; error: string }) => void;
    actions.dismiss.mockReturnValue(new Promise((resolve) => (refuse = resolve)));
    actions.markRead.mockResolvedValue({ ok: true, unread: 2 });
    const clearing = store.clearOne(list[0]);
    expect(await store.readOne(list[1])).toBeNull();
    refuse({ ok: false, error: "No" });
    expect(await clearing).toBe("No");

    const state = store.getNotificationState();
    expect([...state.read]).toEqual([list[1].id]);
    expect([...state.cleared]).toEqual([]);
    // The server counted after the first change was made, and before it failed.
    expect(state.unread).toBe(2);
  });

  it("puts the count back when nothing else happened", async () => {
    const store = await setup();
    actions.markRead.mockResolvedValue({ ok: false, error: "No" });
    await store.readAll(list[0].createdAt);
    expect(store.getNotificationState()).toMatchObject({ unread: 3, readUntil: 0 });
  });
});
