import { describe, expect, it } from "vitest";
import {
  MAX_PAGE,
  compareItems,
  defaultListParams,
  effectiveTypes,
  listHref,
  matchesList,
  parseListParams,
  searchTerms,
} from "./query";
import type { LibraryItem } from "./types";

function item(overrides: Partial<LibraryItem> = {}): LibraryItem {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    type: "note",
    title: "Lemon tart idea",
    description: "Lemon tart idea with a thyme crust",
    originalUrl: null,
    canonicalUrl: null,
    source: "Quick Note",
    thumbnailUrl: null,
    metadata: {},
    notes: null,
    review: null,
    origin: "written",
    favorite: false,
    rating: null,
    completedOn: null,
    status: "saved",
    archivedAt: null,
    deletedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    files: [],
    enrichment: { status: "pending", error: null },
    lockedFields: [],
    tags: [],
    collections: [],
    ...overrides,
  };
}

describe("parseListParams", () => {
  it("returns defaults for an empty URL", () => {
    expect(parseListParams({})).toEqual(defaultListParams);
  });

  it("reads valid values", () => {
    expect(
      parseListParams({
        q: "tart",
        type: "recipe",
        sort: "title",
        page: "3",
      }),
    ).toEqual({
      ...defaultListParams,
      q: "tart",
      type: "recipe",
      sort: "title",
      page: 3,
    });
  });

  it("reads the advanced filters", () => {
    const tag = "11111111-1111-4111-8111-111111111111";
    const collection = "22222222-2222-4222-8222-222222222222";
    expect(
      parseListParams({
        tags: `${tag},not-a-uuid,${tag.toUpperCase()}`,
        collection,
        platform: "youtube",
        fav: "1",
        saved: "30",
        archived: "include",
        sort: "updated",
      }),
    ).toEqual({
      ...defaultListParams,
      tags: [tag],
      collection,
      platform: "youtube",
      favorite: true,
      saved: 30,
      archived: "include",
      sort: "updated",
    });
    expect(
      parseListParams({ platform: "myspace", saved: "12", archived: "all", collection: "x" }),
    ).toEqual(defaultListParams);
  });

  it("uses the list's own default sort", () => {
    expect(parseListParams({}, "manual").sort).toBe("manual");
  });

  it("ignores invalid values instead of failing", () => {
    expect(
      parseListParams({
        type: "spaceship",
        sort: "random",
        page: "-4",
      }),
    ).toEqual({ ...defaultListParams, page: 1 });
    expect(parseListParams({ page: "9999" }).page).toBe(MAX_PAGE);
    expect(parseListParams({ page: "abc" }).page).toBe(1);
  });

  it("takes the first value of repeated params and caps the query length", () => {
    expect(parseListParams({ q: ["a", "b"] }).q).toBe("a");
    expect(parseListParams({ q: "x".repeat(500) }).q).toHaveLength(200);
  });
});

describe("listHref", () => {
  it("leaves defaults out of the URL", () => {
    expect(listHref("/library", defaultListParams)).toBe("/library");
  });

  it("encodes the non-default params", () => {
    expect(
      listHref("/library/notes", { q: " lemon tart ", sort: "oldest", page: 2, type: "quote" }),
    ).toBe("/library/notes?q=lemon+tart&type=quote&sort=oldest&page=2");
  });

  it("round-trips the advanced filters", () => {
    const params = {
      ...defaultListParams,
      tags: ["11111111-1111-4111-8111-111111111111", "33333333-3333-4333-8333-333333333333"],
      collection: "22222222-2222-4222-8222-222222222222",
      platform: "instagram" as const,
      favorite: true,
      saved: 7 as const,
      archived: "only" as const,
      sort: "updated" as const,
    };
    const url = new URL(listHref("/library", params), "http://x");
    expect(parseListParams(Object.fromEntries(url.searchParams))).toEqual(params);
  });

  it("leaves the list's default sort out of the URL", () => {
    expect(listHref("/library/collections/x", { sort: "manual" }, "manual")).toBe(
      "/library/collections/x",
    );
    expect(listHref("/library/collections/x", { sort: "recent" }, "manual")).toBe(
      "/library/collections/x?sort=recent",
    );
  });

  it("round-trips through parseListParams", () => {
    const params = { ...defaultListParams, q: "100% rye", type: "book" as const, page: 4 };
    const url = new URL(listHref("/library", params), "http://x");
    expect(parseListParams(Object.fromEntries(url.searchParams))).toEqual(params);
  });
});

describe("search helpers", () => {
  it("splits into lower-case words", () => {
    expect(searchTerms("  Lemon   TART ")).toEqual(["lemon", "tart"]);
    expect(searchTerms("")).toEqual([]);
    // Filters write a tag as "#weekend", so that's how people look for one.
    expect(searchTerms("#Weekend c#  #")).toEqual(["weekend", "c#", "#"]);
  });
});

describe("effectiveTypes", () => {
  it("combines section types with Home categories and the type filter", () => {
    expect(effectiveTypes({ state: "active" }, defaultListParams)).toBeUndefined();
    expect(
      effectiveTypes({ state: "active", types: ["note", "quote"] }, defaultListParams),
    ).toEqual(["note", "quote"]);
    expect(
      effectiveTypes(
        { state: "active", types: ["note", "quote"] },
        { ...defaultListParams, type: "quote" },
      ),
    ).toEqual(["quote"]);
    expect(effectiveTypes({ state: "active" }, { ...defaultListParams, type: "tv_show" })).toEqual([
      "tv_show",
    ]);
    // A type outside the section matches nothing.
    expect(
      effectiveTypes({ state: "active", types: ["book"] }, { ...defaultListParams, type: "note" }),
    ).toEqual([]);
  });
});

describe("matchesList", () => {
  const active = { state: "active" } as const;

  it("separates active, archived and trashed items", () => {
    const archived = item({ archivedAt: new Date().toISOString() });
    const trashed = item({ deletedAt: new Date().toISOString(), archivedAt: null });
    expect(matchesList(item(), active, defaultListParams)).toBe(true);
    expect(matchesList(archived, active, defaultListParams)).toBe(false);
    expect(matchesList(archived, { state: "archived" }, defaultListParams)).toBe(true);
    expect(matchesList(trashed, { state: "archived" }, defaultListParams)).toBe(false);
    expect(matchesList(trashed, { state: "trashed" }, defaultListParams)).toBe(true);
  });

  it("applies favorites, recency and types", () => {
    expect(matchesList(item(), { ...active, favorite: true }, defaultListParams)).toBe(false);
    expect(
      matchesList(item({ favorite: true }), { ...active, favorite: true }, defaultListParams),
    ).toBe(true);
    const old = item({ createdAt: "2020-01-01T00:00:00Z" });
    expect(matchesList(old, { ...active, recentDays: 30 }, defaultListParams)).toBe(false);
    expect(matchesList(item(), { ...active, types: ["recipe"] }, defaultListParams)).toBe(false);
  });

  it("matches every search word across text, notes and metadata", () => {
    const quote = item({
      type: "quote",
      description: "Stay hungry",
      metadata: { attribution: "Stewart Brand" },
    });
    expect(matchesList(quote, active, { ...defaultListParams, q: "hungry brand" })).toBe(true);
    expect(matchesList(quote, active, { ...defaultListParams, q: "hungry jobs" })).toBe(false);
    expect(
      matchesList(item({ notes: "for Sunday" }), active, { ...defaultListParams, q: "sunday" }),
    ).toBe(true);
    expect(
      matchesList(item({ title: "Tiramisù" }), active, { ...defaultListParams, q: "tiramisu" }),
    ).toBe(true);
  });

  it("keeps archived saves in collections but never trashed ones", () => {
    const kept = { state: "kept" } as const;
    expect(matchesList(item({ archivedAt: "2026-01-01T00:00:00Z" }), kept, defaultListParams)).toBe(
      true,
    );
    expect(matchesList(item({ deletedAt: "2026-01-01T00:00:00Z" }), kept, defaultListParams)).toBe(
      false,
    );
    const archived = item({ archivedAt: "2026-01-01T00:00:00Z" });
    expect(matchesList(archived, active, { ...defaultListParams, archived: "include" })).toBe(true);
    expect(matchesList(item(), active, { ...defaultListParams, archived: "only" })).toBe(false);
  });

  it("applies tags (all of them), platform, favorites and the saved window", () => {
    const veg = { id: "11111111-1111-4111-8111-111111111111", name: "Vegetarian" };
    const quick = { id: "22222222-2222-4222-8222-222222222222", name: "Quick" };
    const tagged = item({ tags: [veg] });
    expect(matchesList(tagged, active, { ...defaultListParams, tags: [veg.id] })).toBe(true);
    expect(matchesList(tagged, active, { ...defaultListParams, tags: [veg.id, quick.id] })).toBe(
      false,
    );
    const yt = item({ type: "video", originalUrl: "https://www.youtube.com/watch?v=x" });
    expect(matchesList(yt, active, { ...defaultListParams, platform: "youtube" })).toBe(true);
    expect(matchesList(yt, active, { ...defaultListParams, platform: "tiktok" })).toBe(false);
    expect(matchesList(item(), active, { ...defaultListParams, favorite: true })).toBe(false);
    const old = item({ createdAt: "2020-01-01T00:00:00Z" });
    expect(matchesList(old, active, { ...defaultListParams, saved: 7 })).toBe(false);
  });

  it("finds saves by tag name", () => {
    const tagged = item({ tags: [{ id: "t", name: "Weeknight" }] });
    expect(matchesList(tagged, active, { ...defaultListParams, q: "weeknight" })).toBe(true);
  });
});

describe("compareItems", () => {
  const a = item({ id: "a", title: "banana", createdAt: "2026-01-01T00:00:00Z" });
  const b = item({ id: "b", title: "Apple", createdAt: "2026-02-01T00:00:00Z" });
  const c = item({ id: "c", title: "cherry", createdAt: "2026-03-01T00:00:00Z" });

  it("sorts newest, oldest and alphabetically (ignoring case)", () => {
    expect([a, b, c].sort(compareItems("recent")).map((i) => i.id)).toEqual(["c", "b", "a"]);
    expect([c, a, b].sort(compareItems("oldest")).map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect([c, a, b].sort(compareItems("title")).map((i) => i.id)).toEqual(["b", "a", "c"]);
  });

  it("sorts by last update and keeps collection order as given", () => {
    const x = item({ id: "x", updatedAt: "2026-05-01T00:00:00Z" });
    const y = item({ id: "y", updatedAt: "2026-06-01T00:00:00Z" });
    expect([x, y].sort(compareItems("updated")).map((i) => i.id)).toEqual(["y", "x"]);
    expect([x, y].sort(compareItems("manual")).map((i) => i.id)).toEqual(["x", "y"]);
  });
});
