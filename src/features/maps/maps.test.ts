import { describe, expect, it } from "vitest";
import { isProtectedPath } from "@/features/auth/routes";
import { toPublicRecommendation } from "@/features/publishing/types";
import { MAP_CATEGORIES, mapCategoryMeta } from "./categories";
import { mapsHref, parseMaps } from "./filters";
import { mergeLocations } from "./locations";
import { newMapSchema, saveMapSchema } from "./schema";
import { composeMapSections } from "./sections";
import { mapStops } from "./stops";
import { toMapSummary, toPlaces, type MapSummary } from "./types";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Row = Parameters<typeof toPlaces>[0][number];
const placeRow = (n: number, spot: [number, number] | null = null): Row => ({
  id: uuid(n),
  type: "place",
  title: `Place ${n}`,
  caption: null,
  description: null,
  rating: null,
  experience: null,
  source_url: null,
  source: null,
  details: {},
  published_at: "2026-12-01T00:00:00Z",
  author_username: "ava",
  author_display_name: "Ava",
  author_avatar_path: null,
  cover_id: null,
  cover_width: null,
  cover_height: null,
  cover_credit: null,
  cover_credit_url: null,
  featured_position: null,
  like_count: 0,
  comment_count: 0,
  latitude: spot?.[0] ?? null,
  longitude: spot?.[1] ?? null,
});
const place = (n: number) => toPublicRecommendation(placeRow(n))!;

const summary = (id: string, saves = 0) => ({ id, saves }) as MapSummary;

describe("mapStops", () => {
  const sections = [
    { id: "beach", title: "Beach", description: null },
    { id: "empty", title: "Empty", description: "Nothing here" },
    { id: "town", title: "Town", description: null },
  ];
  const entry = (n: number, sectionId: string | null) => ({
    id: `e${n}`,
    sectionId,
    note: null,
    recommendation: place(n),
  });

  it("numbers places once, in reading order, pinned or not", () => {
    const groups = mapStops({
      sections,
      entries: [entry(1, "town"), entry(2, null), entry(3, "beach"), entry(4, "town")],
      locations: { [uuid(3)]: { lat: 15, lng: 73 }, [uuid(4)]: { lat: 16, lng: 74 } },
    });
    expect(
      groups.map((g) => [g.section?.id ?? null, g.stops.map((s) => [s.number, s.id])]),
    ).toEqual([
      [null, [[1, "e2"]]],
      ["beach", [[2, "e3"]]],
      [
        "town",
        [
          [3, "e1"],
          [4, "e4"],
        ],
      ],
    ]);
    const stops = groups.flatMap((g) => g.stops);
    expect(stops.filter((s) => s.location).map((s) => s.number)).toEqual([2, 4]);
  });

  it("copes with nothing at all", () => {
    expect(mapStops({ sections, entries: [], locations: {} })).toEqual([]);
  });
});

describe("locations", () => {
  it("only come from rows that carry them", () => {
    const { places, locations } = toPlaces([placeRow(1, [15.3, 74.1]), placeRow(2)]);
    expect(places.map((p) => p.id)).toEqual([uuid(1), uuid(2)]);
    expect(locations).toEqual({ [uuid(1)]: { lat: 15.3, lng: 74.1 } });
    // Never part of the recommendation itself.
    expect(JSON.stringify(places)).not.toMatch(/15\.3|74\.1|latitude|longitude/);
  });

  it("forget a location that's no longer shared", () => {
    const spot = { lat: 1, lng: 2 };
    expect(mergeLocations({ a: spot, b: spot }, ["a", "c"], { c: spot })).toEqual({
      b: spot,
      c: spot,
    });
  });
});

describe("map filters", () => {
  it("round-trip through the address", () => {
    const state = {
      category: "food" as const,
      destination: "goa",
      following: true,
      sort: "popular" as const,
    };
    const query = Object.fromEntries(new URL(mapsHref(state), "http://x").searchParams);
    expect(parseMaps(query)).toEqual({ ...state, filtered: true });
  });

  it("tell the front page from a full list", () => {
    expect(mapsHref()).toBe("/maps");
    expect(parseMaps({}).filtered).toBe(false);
    expect(mapsHref({ sort: "recent" })).toBe("/maps?sort=recent");
    expect(parseMaps({ sort: "recent" }).filtered).toBe(true);
    expect(mapsHref({ sort: "recent", category: "food" })).toBe("/maps?category=food");
  });

  it("ignore anything unknown", () => {
    expect(
      parseMaps({ category: "drop table", destination: "%' or 1=1", sort: "x", following: "yes" }),
    ).toEqual({
      category: null,
      destination: null,
      following: false,
      sort: "recent",
      filtered: false,
    });
  });
});

describe("composeMapSections", () => {
  it("shows each map once, and only calls saved ones popular", () => {
    const [a, b, c, d] = [summary("a", 3), summary("b", 1), summary("c"), summary("d")];
    const result = composeMapSections({
      featured: [a],
      following: [a, d],
      popular: [a, b, c],
      recent: [d, c, b, a],
    });
    expect(
      Object.fromEntries(Object.entries(result).map(([k, v]) => [k, v.map((m) => m.id)])),
    ).toEqual({ featured: ["a"], following: ["d"], popular: ["b"], recent: ["c"] });
  });
});

describe("map schemas", () => {
  const info = { title: " Best  cafés ", description: "", category: "food", destination: " Goa " };
  const save = {
    ...info,
    revision: 1,
    sections: [{ id: uuid(9), title: "By the sea", description: null }],
    entries: [{ id: uuid(1), publicationId: uuid(2), sectionId: uuid(9), note: null }],
  };

  it("clean text and require a title and a known category", () => {
    expect(newMapSchema.parse(info)).toEqual({
      title: "Best cafés",
      description: null,
      category: "food",
      destination: "Goa",
    });
    expect(newMapSchema.safeParse({ ...info, title: " " }).success).toBe(false);
    expect(newMapSchema.safeParse({ ...info, category: "crime" }).success).toBe(false);
  });

  it("have no way to send a location", () => {
    expect(saveMapSchema.safeParse(save).success).toBe(true);
    const [entry] = save.entries;
    for (const extra of [{ latitude: 1, longitude: 2 }, { location: { lat: 1, lng: 2 } }]) {
      expect(saveMapSchema.safeParse({ ...save, entries: [{ ...entry, ...extra }] }).success).toBe(
        false,
      );
      expect(saveMapSchema.safeParse({ ...save, ...extra }).success).toBe(false);
    }
  });

  it("reject a place in a group that isn't there", () => {
    expect(saveMapSchema.safeParse({ ...save, sections: [] }).success).toBe(false);
  });
});

it("every category has a label", () => {
  for (const id of MAP_CATEGORIES) expect(mapCategoryMeta[id].label).toBeTruthy();
});

it("incomplete rows aren't maps", () => {
  expect(toMapSummary({ id: uuid(1), slug: null } as never)).toBeNull();
});

it("Community Maps are open to everyone; the private map isn't", () => {
  expect(isProtectedPath("/maps")).toBe(false);
  expect(isProtectedPath("/maps/best-cafes-1a2b3c4d")).toBe(false);
  for (const path of ["/map", "/profile/maps", "/library/maps"]) {
    expect(isProtectedPath(path), path).toBe(true);
  }
});
