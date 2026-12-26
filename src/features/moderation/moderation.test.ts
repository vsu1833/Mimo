import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rpc: vi.fn(), user: null as { id: string } | null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: db.rpc }) }));
vi.mock("@/features/profile/data", () => ({
  getSessionUser: async () => db.user,
  requireViewer: async () => ({ id: "me" }),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));

import { decide, declineReview, updateReport } from "./actions";
import { requireAdministrator } from "./data";
import { changeLabel, decisionsFor, parseQueueFilters, publicHref, queueHref } from "./types";

const ID = "00000000-0000-4000-8000-000000000001";

describe("queue filters", () => {
  it("fall back to open reports by priority", () => {
    const defaults = parseQueueFilters({
      view: "everything",
      status: ["open", "all"],
      reason: "because",
      type: "note",
      sort: "random",
      page: "-3",
    });
    expect(defaults).toEqual({
      view: "reports",
      status: "open",
      reason: null,
      type: null,
      sort: "priority",
      page: 1,
    });
    expect(queueHref(defaults)).toBe("/admin/moderation");
  });

  it("survive a round trip through the address", () => {
    const filters = {
      view: "reports",
      status: "all",
      reason: "hate",
      type: "comment",
      sort: "newest",
      page: 3,
    } as const;
    const params = Object.fromEntries(new URL(queueHref(filters), "http://x").searchParams);
    expect(parseQueueFilters(params)).toEqual(filters);
  });
});

describe("decisions", () => {
  const levels = (...args: Parameters<typeof decisionsFor>) =>
    decisionsFor(...args).map((option) => option.level);

  it("offers only what changes something", () => {
    expect(levels("map", "published")).toEqual(["under_review", "removed"]);
    expect(levels("map", "under_review")).toEqual(["removed", "none"]);
    expect(levels("comment", "removed")).toEqual(["under_review", "none"]);
    expect(levels("profile", "active")).toEqual(["restricted", "suspended"]);
    expect(levels("profile", "suspended")).toEqual(["restricted", "none"]);
    expect(levels("recommendation", null)).toEqual([]);
  });

  it("links to content where the public sees it", () => {
    expect(publicHref("comment", "c", { publication_id: "p" })).toBe("/p/p#comment-c");
    expect(publicHref("map", "m", { slug: "goa" })).toBe("/maps/goa");
    expect(publicHref("map", "m", null)).toBeNull();
  });
});

describe("the history", () => {
  it("tells a report being looked at from content that's hidden", () => {
    const change = { from: "pending", to: "under_review" };
    expect(changeLabel({ ...change, action: "report_under_review" })).toBe(
      "Pending → Under review",
    );
    expect(changeLabel({ action: "under_review", from: "published", to: "under_review" })).toBe(
      "Public → Hidden for review",
    );
    expect(changeLabel({ action: "note", from: null, to: null })).toBeNull();
  });
});

describe("access", () => {
  beforeEach(() => {
    db.rpc.mockReset();
    db.user = { id: "me" };
  });

  it("shows everyone else a page that doesn't exist", async () => {
    db.rpc.mockResolvedValue({ data: false, error: null });
    await expect(requireAdministrator()).rejects.toThrow("NOT_FOUND");
    db.rpc.mockResolvedValue({ data: true, error: null });
    await expect(requireAdministrator()).resolves.toEqual({ id: "me" });
  });

  it("refuses every action before reaching the database", async () => {
    db.rpc.mockResolvedValue({ data: false, error: null });
    const decision = {
      type: "map",
      id: ID,
      level: "removed",
      from: "published",
      reason: "spam",
      reportId: null,
    } as const;
    const results = await Promise.all([
      decide(decision),
      updateReport({ id: ID, status: "resolved" }),
      declineReview({ type: "map", id: ID }),
    ]);
    expect(results.every((result) => !result.ok)).toBe(true);
    expect(db.rpc.mock.calls.map(([name]) => name)).toEqual(Array(3).fill("is_administrator"));

    db.user = null;
    db.rpc.mockClear();
    expect((await decide(decision)).ok).toBe(false);
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
