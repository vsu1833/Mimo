import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/profile/data", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { searchArgs } = await import("./data");
const { PAGE_SIZE, defaultListParams } = await import("./query");

const TAG_A = "11111111-1111-4111-8111-111111111111";
const TAG_B = "22222222-2222-4222-8222-222222222222";

describe("searchArgs", () => {
  it("maps a section and its URL filters to the database search", () => {
    const { empty, args } = searchArgs(
      { state: "active", types: ["video"] },
      {
        ...defaultListParams,
        q: "Lemon  tart",
        tags: [TAG_A],
        platform: "youtube",
        favorite: true,
        archived: "include",
        sort: "updated",
        page: 2,
      },
    );
    expect(empty).toBe(false);
    expect(args).toMatchObject({
      p_state: "kept",
      p_types: ["video"],
      p_platforms: ["youtube"],
      p_tag_ids: [TAG_A],
      p_favorite: true,
      p_terms: ["lemon", "tart"],
      p_sort: "updated",
      p_limit: 2 * PAGE_SIZE,
      p_offset: 0,
    });
  });

  it("combines smart rules with the filters on top", () => {
    const { args } = searchArgs(
      { state: "active" },
      { ...defaultListParams, tags: [TAG_B] },
      { rules: { types: ["recipe", "book"], tags: [TAG_A], savedWithinDays: 30 } },
    );
    expect(args.p_types).toEqual(["recipe", "book"]);
    expect(args.p_tag_ids).toEqual([TAG_B, TAG_A]);
    expect(typeof args.p_saved_after).toBe("string");
  });

  it("narrows a smart collection's types with the type filter", () => {
    const narrowed = searchArgs(
      { state: "active" },
      { ...defaultListParams, type: "recipe" },
      { rules: { types: ["recipe", "book"] } },
    );
    expect(narrowed.args.p_types).toEqual(["recipe"]);
    const none = searchArgs(
      { state: "active" },
      { ...defaultListParams, type: "video" },
      { rules: { types: ["recipe"] } },
    );
    expect(none.empty).toBe(true);
  });

  it("knows when favorites and 'not favorites' can't both hold", () => {
    expect(
      searchArgs({ state: "active", favorite: true }, defaultListParams, {
        rules: { favorite: false },
      }).empty,
    ).toBe(true);
    expect(
      searchArgs({ state: "active" }, defaultListParams, { rules: { favorite: false } }).args
        .p_favorite,
    ).toBe(false);
  });

  it("uses collection order only inside a hand-picked collection", () => {
    const params = { ...defaultListParams, sort: "manual" as const };
    expect(searchArgs({ state: "kept" }, params, { collectionId: TAG_A }).args).toMatchObject({
      p_sort: "position",
      p_collection_id: TAG_A,
    });
    expect(searchArgs({ state: "active" }, params).args.p_sort).toBe("recent");
  });

  it("turns a date range into an inclusive window", () => {
    const { args } = searchArgs({ state: "active" }, defaultListParams, {
      rules: { savedAfter: "2026-03-01", savedBefore: "2026-03-31" },
    });
    expect(args.p_saved_after).toBe("2026-03-01T00:00:00.000Z");
    expect(args.p_saved_before).toBe("2026-04-01T00:00:00.000Z");
  });
});
