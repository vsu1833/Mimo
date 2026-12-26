import { describe, expect, it } from "vitest";
import {
  collectionSort,
  describeFilters,
  exploreHref,
  isDistinctInterest,
  isTopicKey,
  MAX_TOPICS,
  NO_FILTERS,
  parseExplore,
  recommendationSort,
  toggled,
  topicName,
  type ExploreState,
} from "./filters";

const state = (changes: Partial<ExploreState>): ExploreState => ({ ...NO_FILTERS, ...changes });

/** An address read back from a state. */
function roundTrip(changes: Partial<ExploreState>) {
  const url = new URL(exploreHref("/explore", changes), "http://localhost");
  return parseExplore(Object.fromEntries(url.searchParams));
}

describe("parseExplore", () => {
  it("is the front page without filters", () => {
    expect(parseExplore({})).toEqual(NO_FILTERS);
    expect(parseExplore({ q: "   " })).toEqual(NO_FILTERS);
  });

  it("reads several types and topics, once each", () => {
    const read = parseExplore({ type: "book,movie,book", topic: "sci-fi,café,sci-fi" });
    expect(read.types).toEqual(["book", "movie"]);
    expect(read.topics).toEqual(["sci-fi", "café"]);
    expect(read.view).toBe("recommendations");
    expect(parseExplore({ type: ["book", "movie"] }).types).toEqual(["book", "movie"]);
  });

  it("ignores anything it doesn't know", () => {
    expect(
      parseExplore({
        view: "admin",
        type: "book,secrets",
        topic: "a'; drop table,ok-topic,-x,%",
        interest: "spying",
        sort: "evil",
      }),
    ).toEqual(state({ view: "recommendations", types: ["book"], topics: ["ok-topic"] }));
    expect(
      parseExplore({ topic: Array.from({ length: 30 }, (_, i) => `t${i}`) }).topics,
    ).toHaveLength(MAX_TOPICS);
  });

  it("shows an overview for a search, and a list for filters", () => {
    expect(parseExplore({ q: "dune" }).view).toBe("all");
    expect(parseExplore({ q: "@ava" }).query).toBe("ava");
    expect(parseExplore({ interest: "travel" }).view).toBe("recommendations");
    expect(parseExplore({ sort: "trending" })).toEqual(
      state({ view: "recommendations", sort: "trending" }),
    );
    // Everything about nothing is just the front page.
    expect(parseExplore({ view: "all" }).view).toBeNull();
    expect(parseExplore({ view: "all", type: "book" }).view).toBe("recommendations");
  });

  it("only accepts sorts that belong to the view", () => {
    expect(parseExplore({ view: "people", sort: "active" }).sort).toBe("active");
    expect(parseExplore({ view: "people", sort: "trending" }).sort).toBeNull();
    expect(parseExplore({ view: "collections", sort: "for_you" }).sort).toBeNull();
    // An old people link without a view.
    expect(parseExplore({ sort: "suggested" })).toEqual(NO_FILTERS);
  });
});

describe("exploreHref", () => {
  it("keeps every filter in the address", () => {
    for (const changes of [
      {},
      { view: "all", query: "dune & co" },
      { view: "recommendations", query: "dune", types: ["book", "movie"], sort: "popular" },
      { view: "recommendations", topics: ["café", "sci-fi"], interest: "food" },
      { view: "recommendations", sort: "recent" },
      { view: "recommendations" },
      { view: "people", sort: "popular", interest: "travel" },
      { view: "people", query: "ava" },
      { view: "collections", sort: "popular", types: ["place"] },
      { view: "collections" },
    ] satisfies Partial<ExploreState>[]) {
      expect(roundTrip(changes), JSON.stringify(changes)).toEqual(state(changes));
    }
  });

  it("leaves out what's implied and stays readable", () => {
    expect(exploreHref("/discover")).toBe("/discover");
    expect(exploreHref("/explore", { view: "recommendations", types: ["book", "movie"] })).toBe(
      "/explore?type=book,movie",
    );
    expect(exploreHref("/explore", { view: "all", query: "dune" })).toBe("/explore?q=dune");
  });

  it("restores the list when a filter is added and removed again", () => {
    const start = state({ view: "recommendations", types: ["book"], query: "sea" });
    const added = toggled(start.types, "movie");
    expect(added).toEqual(["book", "movie"]);
    expect(toggled(added, "movie")).toEqual(start.types);
  });
});

describe("sorting defaults", () => {
  it("matches a search, otherwise newest", () => {
    expect(recommendationSort(state({}), true)).toBe("recent");
    expect(recommendationSort(state({ query: "sea" }), true)).toBe("relevance");
    expect(collectionSort(state({ query: "sea" }))).toBe("relevance");
  });

  it("doesn't offer what can't apply", () => {
    expect(recommendationSort(state({ sort: "relevance" }), true)).toBe("recent");
    expect(recommendationSort(state({ sort: "for_you" }), false)).toBe("recent");
    expect(recommendationSort(state({ sort: "for_you" }), true)).toBe("for_you");
    expect(collectionSort(state({ sort: "relevance" }))).toBe("recent");
  });
});

describe("interests", () => {
  it("aren't offered twice when a type means the same", () => {
    expect(isDistinctInterest("books")).toBe(false);
    expect(isDistinctInterest("food")).toBe(true);
    expect(isDistinctInterest("travel")).toBe(true);
  });
});

describe("topics", () => {
  it("accepts keys in any script and nothing else", () => {
    for (const key of ["sci-fi", "café", "日本", "r-and-b", "90s", "हिन्दी"]) {
      expect(isTopicKey(key), key).toBe(true);
    }
    for (const key of ["", "a", "two words", "-x", "x-", "a--b", "a,b", "x".repeat(61), null, 4]) {
      expect(isTopicKey(key), String(key)).toBe(false);
    }
  });

  it("names a topic and describes what's selected", () => {
    expect(topicName("sci-fi")).toBe("Sci fi");
    expect(
      describeFilters(
        { types: ["book", "movie"], topics: ["sci-fi"], interest: "travel", query: "sea" },
        new Map([["sci-fi", "Sci-Fi"]]),
      ),
    ).toBe("Books, Movies · Sci-Fi · Travel · “sea”");
    expect(describeFilters(NO_FILTERS)).toBe("");
  });
});
