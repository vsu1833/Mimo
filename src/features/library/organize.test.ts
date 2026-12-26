import { describe, expect, it } from "vitest";
import {
  collectionDetailsSchema,
  describeRules,
  normalizeTagName,
  parseSmartRules,
  smartRulesSchema,
  splitTagNames,
  tagNameSchema,
} from "./organize";
import { sourcePlatformOf } from "./platforms";
import type { LibraryItem } from "./types";
import { toVisibility } from "./visibility";

const TAG = "11111111-1111-4111-8111-111111111111";

describe("tag names", () => {
  it("normalizes whitespace, commas and length", () => {
    expect(normalizeTagName("  weeknight   dinners ")).toBe("weeknight dinners");
    expect(normalizeTagName("a,b")).toBe("a b");
    // Typed the way the app shows it, without becoming "##gift" next to "gift".
    expect(normalizeTagName(" #gift ")).toBe("gift");
    expect(normalizeTagName("## slow mornings")).toBe("slow mornings");
    expect(normalizeTagName("C#")).toBe("C#");
    expect(normalizeTagName("#")).toBe("");
    expect(normalizeTagName("x".repeat(80))).toHaveLength(40);
  });

  it("splits a comma list and drops duplicates regardless of case", () => {
    expect(splitTagNames("Vegan, vegan , Quick,, ")).toEqual(["Vegan", "Quick"]);
  });

  it("rejects empty names", () => {
    expect(tagNameSchema.safeParse("   ").success).toBe(false);
    expect(tagNameSchema.safeParse("Travel").success).toBe(true);
  });
});

describe("smart collection rules", () => {
  it("accepts the documented conditions and removes duplicates", () => {
    const parsed = smartRulesSchema.parse({
      types: ["recipe", "recipe"],
      tags: [TAG],
      platforms: ["youtube"],
      favorite: true,
      savedWithinDays: 30,
      statuses: ["completed"],
    });
    expect(parsed).toEqual({
      types: ["recipe"],
      tags: [TAG],
      platforms: ["youtube"],
      favorite: true,
      savedWithinDays: 30,
      statuses: ["completed"],
    });
  });

  it("requires at least one condition", () => {
    expect(smartRulesSchema.safeParse({}).success).toBe(false);
  });

  it("rejects unknown keys, bad values and backwards date ranges", () => {
    expect(smartRulesSchema.safeParse({ owner: "x" }).success).toBe(false);
    expect(smartRulesSchema.safeParse({ types: ["spaceship"] }).success).toBe(false);
    expect(smartRulesSchema.safeParse({ tags: ["not-a-uuid"] }).success).toBe(false);
    expect(smartRulesSchema.safeParse({ savedWithinDays: 0 }).success).toBe(false);
    expect(smartRulesSchema.safeParse({ savedWithinDays: 1.5 }).success).toBe(false);
    expect(
      smartRulesSchema.safeParse({ savedAfter: "2026-05-01", savedBefore: "2026-04-01" }).success,
    ).toBe(false);
    expect(smartRulesSchema.safeParse({ savedAfter: "May 1" }).success).toBe(false);
  });

  it("reads stored rules defensively", () => {
    expect(parseSmartRules({ types: ["recipe"] })).toEqual({ types: ["recipe"] });
    expect(parseSmartRules("nonsense")).toBeNull();
    expect(parseSmartRules(null)).toBeNull();
  });

  it("describes rules in plain words", () => {
    expect(
      describeRules({ types: ["recipe"], tags: [TAG] }, new Map([[TAG, "Vegetarian"]])),
    ).toEqual(["Recipes", "tagged Vegetarian"]);
    expect(describeRules({ platforms: ["youtube"], savedWithinDays: 30 }, new Map())).toEqual([
      "Everything",
      "from YouTube",
      "saved in the last 30 days",
    ]);
    expect(describeRules({ tags: [TAG] }, new Map())).toContain("tagged a deleted tag");
  });
});

describe("collection details", () => {
  it("trims the name, requires it and turns an empty description into null", () => {
    const details = { name: "  Lisbon   trip ", description: "  ", visibility: "public" };
    expect(collectionDetailsSchema.parse(details)).toEqual({
      name: "Lisbon trip",
      description: null,
      visibility: "public",
    });
    expect(collectionDetailsSchema.safeParse({ ...details, name: " " }).success).toBe(false);
    for (const [length, fits] of [
      [120, true],
      [121, false],
    ] as const) {
      expect(
        collectionDetailsSchema.safeParse({ ...details, name: "x".repeat(length) }).success,
      ).toBe(fits);
    }
  });

  it("needs to say who sees it, and knows two answers", () => {
    const details = { name: "Lisbon", description: "" };
    expect(collectionDetailsSchema.safeParse(details).success).toBe(false);
    for (const visibility of ["public", "private"]) {
      expect(collectionDetailsSchema.safeParse({ ...details, visibility }).success).toBe(true);
    }
    expect(collectionDetailsSchema.safeParse({ ...details, visibility: "friends" }).success).toBe(
      false,
    );
    expect(toVisibility("public")).toBe("public");
    for (const other of ["private", "PUBLIC", "", null, undefined]) {
      expect(toVisibility(other)).toBe("private");
    }
  });
});

describe("sourcePlatformOf", () => {
  const base = { type: "article", originalUrl: null, canonicalUrl: null } as const;
  const of = (patch: Partial<LibraryItem>) =>
    sourcePlatformOf({ ...base, ...patch } as LibraryItem);

  it("mirrors the database's source_platform column", () => {
    expect(of({ type: "note" })).toBe("note");
    expect(of({ type: "image" })).toBe("upload");
    expect(of({ originalUrl: "https://youtu.be/abc" })).toBe("youtube");
    expect(of({ originalUrl: "https://m.youtube.com/watch?v=1" })).toBe("youtube");
    expect(of({ originalUrl: "https://www.tiktok.com/@a/video/1" })).toBe("tiktok");
    expect(of({ originalUrl: "https://x.com/a/status/1" })).toBe("x");
    expect(of({ originalUrl: "https://notyoutube.com/" })).toBe("web");
    expect(of({ originalUrl: "https://example.com/", canonicalUrl: "https://vimeo.com/1" })).toBe(
      "vimeo",
    );
    expect(of({ originalUrl: "https://github.com/a/b" })).toBe("github");
  });
});

describe("dates in smart rules", () => {
  it("have to exist", () => {
    for (const savedAfter of ["2026-13-45", "2023-02-29", "2026-04-31", "0001-01-01"]) {
      expect(smartRulesSchema.safeParse({ savedAfter }).success).toBe(false);
    }
    expect(smartRulesSchema.safeParse({ savedAfter: "2024-02-29" }).success).toBe(true);
  });
});
