import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicRecommendation } from "@/features/publishing/types";
import {
  connectionsPath,
  isDiscoverSort,
  normalizePeopleQuery,
  sharedInterests,
  TASTE_BOARD_MAX,
} from "./people";

// The follow store calls a Server Action; stand in for it.
const setFollowing = vi.fn();
vi.mock("./actions", () => ({ setFollowing: (...args: unknown[]) => setFollowing(...args) }));

const { requestFollow } = await import("./follow-store");
const { tasteRatio } = await import("./taste-layout");

describe("people search", () => {
  it("cleans search terms the way the database does", () => {
    expect(normalizePeopleQuery("  @@marta  ")).toBe("marta");
    expect(normalizePeopleQuery("a\u0000b\nc")).toBe("abc");
    expect(normalizePeopleQuery(42)).toBe("");
    expect(normalizePeopleQuery("x".repeat(100))).toHaveLength(60);
  });

  it("accepts only known sorts", () => {
    expect(isDiscoverSort("popular")).toBe(true);
    expect(isDiscoverSort("followers desc")).toBe(false);
    expect(isDiscoverSort(undefined)).toBe(false);
  });

  it("finds shared interests in the person's order", () => {
    expect(sharedInterests(["books", "food", "travel"], ["travel", "books"])).toEqual([
      "books",
      "travel",
    ]);
    expect(sharedInterests(["books"], null)).toEqual([]);
  });

  it("builds list paths for your own and public profiles", () => {
    expect(connectionsPath(null, "followers")).toBe("/profile/followers");
    expect(connectionsPath("marta", "following")).toBe("/u/marta/following");
  });

  it("caps the board the same way as the database", () => {
    const sql = readFileSync("supabase/migrations/20261226000000_social.sql", "utf8");
    expect(sql).toContain(`featured_position between 1 and ${TASTE_BOARD_MAX}`);
    expect(sql).toContain(`if wanted > ${TASTE_BOARD_MAX} then`);
  });
});

function rec(overrides: Partial<PublicRecommendation>): PublicRecommendation {
  return {
    id: "r",
    type: "place",
    title: "Café Lumen",
    caption: null,
    description: null,
    rating: null,
    experience: null,
    sourceUrl: null,
    source: null,
    details: {},
    publishedAt: null,
    cover: null,
    author: { username: "marta", displayName: "Marta", avatarUrl: null },
    featuredPosition: 1,
    likes: 0,
    comments: 0,
    ...overrides,
  };
}

describe("Taste Board layout", () => {
  const photo = (width: number, height: number) => ({ src: "/x", width, height });

  it("keeps pictures in their own shape", () => {
    expect(tasteRatio(rec({ cover: photo(1500, 1000) }))).toBe(1.5);
    expect(tasteRatio(rec({ cover: photo(800, 800) }))).toBe(1);
    expect(tasteRatio(rec({ type: "movie", cover: photo(600, 900) }))).toBeCloseTo(2 / 3);
  });

  it("doesn't let a very wide or tall one take over its row", () => {
    expect(tasteRatio(rec({ cover: photo(4000, 1000) }))).toBe(1.8);
    expect(tasteRatio(rec({ cover: photo(500, 2000) }))).toBe(0.62);
  });

  it("has a shape for what comes without a picture or its size", () => {
    expect(tasteRatio(rec({ type: "quote", cover: photo(600, 900) }))).toBeCloseTo(4 / 3);
    expect(tasteRatio(rec({ type: "book", cover: null }))).toBeCloseTo(2 / 3);
    expect(tasteRatio(rec({ cover: null }))).toBe(0.8);
    expect(tasteRatio(rec({ cover: { src: "/x", width: null, height: null } }))).toBeCloseTo(4 / 3);
  });
});

describe("follow state", () => {
  // A block body: returning the mock would make vitest call it as a teardown.
  beforeEach(() => {
    setFollowing.mockReset();
  });

  it("settles on the last click when clicks overlap a request", async () => {
    let release!: () => void;
    setFollowing.mockImplementationOnce(
      (_id: string, follow: boolean) =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, following: follow, followers: 1 });
        }),
    );
    setFollowing.mockImplementation(async (_id: string, follow: boolean) => ({
      ok: true,
      following: follow,
      followers: follow ? 1 : 0,
    }));

    const first = requestFollow("p1", true, { following: false, followers: 0 });
    // Two more clicks while the first request is still in flight.
    expect(await requestFollow("p1", false, { following: false, followers: 0 })).toBeNull();
    expect(await requestFollow("p1", true, { following: false, followers: 0 })).toBeNull();
    release();
    expect(await first).toEqual({ ok: true, following: true });
    // The first request already matched the final wish: no extra round trip.
    expect(setFollowing).toHaveBeenCalledTimes(1);
  });

  it("sends one more request when the wish changed mid-flight", async () => {
    let release!: () => void;
    setFollowing.mockImplementationOnce(
      (_id: string, follow: boolean) =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, following: follow, followers: 1 });
        }),
    );
    setFollowing.mockImplementation(async (_id: string, follow: boolean) => ({
      ok: true,
      following: follow,
      followers: follow ? 1 : 0,
    }));

    const first = requestFollow("p2", true, { following: false, followers: 0 });
    void requestFollow("p2", false, { following: false, followers: 0 });
    release();
    expect(await first).toEqual({ ok: true, following: false });
    expect(setFollowing.mock.calls.map((call) => call[1])).toEqual([true, false]);
  });

  it("goes back to the confirmed state when the server says no", async () => {
    setFollowing.mockResolvedValue({ ok: false, error: "That profile isn't available." });
    const outcome = await requestFollow("p3", true, { following: false, followers: 3 });
    expect(outcome).toEqual({ ok: false, error: "That profile isn't available." });
  });

  it("treats a network failure as an error, not a follow", async () => {
    setFollowing.mockRejectedValue(new Error("offline"));
    const outcome = await requestFollow("p4", true, { following: false, followers: 0 });
    expect(outcome?.ok).toBe(false);
  });
});
