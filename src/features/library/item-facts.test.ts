import { describe, expect, it } from "vitest";
import { itemFacts } from "./item-facts";
import type { ItemType } from "./item-types";
import type { LibraryItem } from "./types";

const item = (type: ItemType, details: Record<string, unknown> = {}, rest = {}) =>
  ({
    type,
    title: "Something",
    description: null,
    source: null,
    originalUrl: null,
    canonicalUrl: null,
    metadata: { details },
    files: [],
    ...rest,
  }) as unknown as LibraryItem;

describe("facts at a glance", () => {
  it("says what matters for each type", () => {
    expect(itemFacts(item("recipe", { total_time: "45 min", cuisine: "Indian, Punjabi" }))).toEqual(
      ["45 min", "Indian"],
    );
    expect(
      itemFacts(item("place", { place_category: "Cafe", city: "Goa", region: "India" })),
    ).toEqual(["Cafe", "Goa"]);
    expect(itemFacts(item("movie", { year: "2009", director: "Rajkumar Hirani, X" }))).toEqual([
      "2009",
      "Rajkumar Hirani",
    ]);
    expect(itemFacts(item("tv_show", { year: "2020", seasons: "5" }))).toEqual([
      "2020",
      "5 seasons",
    ]);
    expect(itemFacts(item("book", { author: "Andy Weir", year: "2021" }))).toEqual([
      "Andy Weir",
      "2021",
    ]);
  });

  it("leaves out what isn't known, and long sentences", () => {
    expect(itemFacts(item("place", { region: "Goa, India" }))).toEqual(["Goa"]);
    expect(
      itemFacts(item("recipe", { total_time: "15 minutes and then a whole night in the fridge" })),
    ).toEqual([]);
    expect(itemFacts(item("note"))).toEqual([]);
  });

  it("falls back to where a save came from", () => {
    const link = { canonicalUrl: "https://www.nytimes.com/x" };
    expect(itemFacts(item("recipe", {}, link))).toEqual(["nytimes.com"]);
    expect(itemFacts(item("article", {}, { ...link, source: "The New York Times" }))).toEqual([
      "The New York Times",
    ]);
    expect(itemFacts(item("movie"))).toEqual([]);
  });
});
