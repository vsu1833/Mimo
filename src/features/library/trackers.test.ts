import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/profile/data", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { searchArgs } = await import("./data");
const { defaultListParams, listHref, matchesList, parseListParams, compareItems } =
  await import("./query");
const { statusLabelsFor, describeRules } = await import("./organize");
const { placeEditSchema, recipeEditSchema, completedOnSchema, ratingSchema } =
  await import("./tracker-schema");

const recipes = { state: "active" as const, types: ["recipe" as const] };

describe("progress filter and rating sort", () => {
  it("reads and writes the progress filter in the URL", () => {
    expect(parseListParams({ progress: "done" }).progress).toBe("done");
    expect(parseListParams({ progress: "nope" }).progress).toBeNull();
    expect(listHref("/library/recipes", { ...defaultListParams, progress: "want" })).toBe(
      "/library/recipes?progress=want",
    );
    expect(parseListParams({ sort: "rating" }).sort).toBe("rating");
  });

  it("maps want/done to statuses, combined with smart rules", () => {
    expect(searchArgs(recipes, { ...defaultListParams, progress: "want" }).args.p_statuses).toEqual(
      ["saved", "in_progress"],
    );
    expect(searchArgs(recipes, { ...defaultListParams, progress: "done" }).args.p_statuses).toEqual(
      ["completed"],
    );
    const conflict = searchArgs(
      recipes,
      { ...defaultListParams, progress: "done" },
      { rules: { statuses: ["saved"] } },
    );
    expect(conflict.empty).toBe(true);
    expect(searchArgs(recipes, { ...defaultListParams, sort: "rating" }).args.p_sort).toBe(
      "rating",
    );
  });

  it("matches and orders items like the server", () => {
    const base = {
      id: "a",
      type: "recipe" as const,
      title: "A",
      description: null,
      originalUrl: null,
      canonicalUrl: null,
      source: null,
      thumbnailUrl: null,
      metadata: {},
      notes: null,
      review: null,
      origin: "library" as const,
      favorite: false,
      status: "saved" as const,
      rating: null,
      completedOn: null,
      archivedAt: null,
      deletedAt: null,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      files: [],
      enrichment: { status: "ready" as const, error: null },
      lockedFields: [],
      tags: [],
      collections: [],
    };
    const cooked = { ...base, id: "b", status: "completed" as const, rating: 8 };
    expect(matchesList(base, recipes, { ...defaultListParams, progress: "want" })).toBe(true);
    expect(matchesList(cooked, recipes, { ...defaultListParams, progress: "want" })).toBe(false);
    expect(matchesList(cooked, recipes, { ...defaultListParams, progress: "done" })).toBe(true);
    expect([base, cooked].sort(compareItems("rating")).map((item) => item.id)).toEqual(["b", "a"]);
  });
});

describe("status wording", () => {
  it("uses recipe and place words when rules are about one of them", () => {
    expect(statusLabelsFor(["recipe"]).saved).toBe("Want to try");
    expect(statusLabelsFor(["place"]).completed).toBe("Visited");
    expect(statusLabelsFor(undefined).saved).toBe("Not started");
    expect(describeRules({ types: ["recipe"], statuses: ["saved"] }, new Map())).toEqual([
      "Recipes",
      "want to try",
    ]);
  });
});

describe("tracker validation", () => {
  const recipe = {
    title: " Lemon tart ",
    description: "",
    notes: "",
    servings: "8",
    prep_time: "",
    cook_time: "",
    total_time: "",
    cuisine: "",
    ingredients: ["200 g flour", "  ", "2 lemons"],
    instructions: ["Mix.", "Bake 25 minutes."],
  };

  it("cleans recipe edits and drops empty list entries", () => {
    const parsed = recipeEditSchema.parse(recipe);
    expect(parsed.title).toBe("Lemon tart");
    expect(parsed.ingredients).toEqual(["200 g flour", "2 lemons"]);
    expect(parsed.prep_time).toBeNull();
  });

  it("rejects an empty name and oversized lists", () => {
    expect(recipeEditSchema.safeParse({ ...recipe, title: "  " }).success).toBe(false);
    expect(
      recipeEditSchema.safeParse({ ...recipe, ingredients: Array(61).fill("salt") }).success,
    ).toBe(false);
  });

  const place = {
    title: "Café Lua",
    description: "",
    notes: "",
    place_category: "Café",
    address: "",
    city: "Lisbon",
    region: "Portugal",
    latitude: "",
    longitude: "",
    website: "",
    phone: "",
    hours: "",
  };

  it("validates coordinates, links and phone numbers instead of storing bad values", () => {
    expect(placeEditSchema.safeParse(place).success).toBe(true);
    expect(
      placeEditSchema.safeParse({ ...place, latitude: "38.7", longitude: "-9.1" }).success,
    ).toBe(true);
    expect(placeEditSchema.safeParse({ ...place, latitude: "123", longitude: "1" }).success).toBe(
      false,
    );
    expect(placeEditSchema.safeParse({ ...place, latitude: "38.7" }).success).toBe(false);
    expect(placeEditSchema.safeParse({ ...place, website: "not a site" }).success).toBe(false);
    expect(placeEditSchema.safeParse({ ...place, phone: "call me" }).success).toBe(false);
    expect(placeEditSchema.safeParse({ ...place, phone: "+351 21 000 0000" }).success).toBe(true);
  });

  it("checks ratings and dates", () => {
    expect(ratingSchema.safeParse(1).success).toBe(true);
    expect(ratingSchema.safeParse(10).success).toBe(true);
    expect(ratingSchema.safeParse(null).success).toBe(true);
    expect(ratingSchema.safeParse(0).success).toBe(false);
    expect(ratingSchema.safeParse(11).success).toBe(false);
    expect(ratingSchema.safeParse(2.5).success).toBe(false);
    expect(completedOnSchema.safeParse("2026-02-30").success).toBe(false);
    expect(completedOnSchema.safeParse("2999-01-01").success).toBe(false);
    expect(completedOnSchema.safeParse("2026-01-15").success).toBe(true);
    expect(completedOnSchema.safeParse(null).success).toBe(true);
  });
});
