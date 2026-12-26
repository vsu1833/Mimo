import { describe, expect, it } from "vitest";

import { mergeDetails, normalizeDetails } from "./details";

describe("place detail validation", () => {
  it("keeps valid coordinates, links and phone numbers", () => {
    expect(
      normalizeDetails("place", {
        latitude: "38.7139",
        longitude: "-9.1394",
        website: "example.com/menu",
        phone: "+351 21 000 0000",
        city: "Lisbon",
        region: "Portugal",
      }),
    ).toEqual({
      latitude: "38.7139",
      longitude: "-9.1394",
      website: "https://example.com/menu",
      phone: "+351 21 000 0000",
      city: "Lisbon",
      region: "Portugal",
    });
  });

  it("drops values that aren't real coordinates, links or numbers", () => {
    expect(
      normalizeDetails("place", {
        latitude: "123",
        longitude: "somewhere",
        website: "javascript:alert(1)",
        phone: "call us",
      }),
    ).toEqual({});
    expect(normalizeDetails("place", { website: "localhost" })).toEqual({});
  });
});

describe("mergeDetails", () => {
  it("changes only what was edited, and keeps other types' fields", () => {
    const stored = { author: "Le Guin", pages: "304", servings: "4" };
    expect(mergeDetails("book", stored, { pages: "310" })).toEqual({
      changed: true,
      details: { author: "Le Guin", pages: "310", servings: "4" },
    });
    expect(mergeDetails("book", stored, { author: "" }).details).toEqual({
      pages: "304",
      servings: "4",
    });
    expect(mergeDetails("book", stored, {}).changed).toBe(false);
  });
});
