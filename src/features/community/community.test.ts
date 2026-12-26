import { describe, expect, it } from "vitest";
import { isLong } from "@/components/ui/folded-text";
import { oneOf, whatTheyDid } from "@/features/publishing/public-details";
import { parsePosition } from "./data";
import { aboutKey, type AboutPost } from "./kept-store";
import { keepAs, keepLabel, keptLabel, keptPlace } from "./types";

describe("what a post can become in the reader's account", () => {
  it("puts things to watch, read, play, visit and cook on their shelf", () => {
    for (const type of ["movie", "tv_show", "book", "game", "place", "recipe"] as const) {
      expect(keepAs({ type, sourceUrl: null })).toBe("shelf");
      expect(keepAs({ type, sourceUrl: "https://example.com" })).toBe("shelf");
    }
  });

  it("saves links as links, and quotes as quotes", () => {
    expect(keepAs({ type: "article", sourceUrl: "https://example.com" })).toBe("link");
    expect(keepAs({ type: "quote", sourceUrl: null })).toBe("quote");
  });

  it("leaves somebody's own pictures, files and notes with them", () => {
    for (const type of ["image", "pdf", "note"] as const) {
      expect(keepAs({ type, sourceUrl: null })).toBeNull();
    }
  });

  it("says what it does, and then where it is", () => {
    expect(keepLabel("movie")).toBe("Want to watch");
    expect(keepLabel("place")).toBe("Want to visit");
    expect(keepLabel("article")).toBe("Save");
    expect(keptLabel({ type: "movie", status: "saved" })).toBe("On your list");
    expect(keptLabel({ type: "movie", status: "completed" })).toBe("Watched");
    expect(keptLabel({ type: "article", status: "saved" })).toBe("Saved");
    expect(keptPlace("book")).toBe("Books");
    expect(keptPlace("article")).toBe("Saved");
  });

  const about = (post: Partial<AboutPost>) =>
    aboutKey({
      type: "movie",
      title: "Dune",
      description: null,
      sourceUrl: null,
      details: {},
      ...post,
    });

  it("knows two posts about one film, and tells two films apart", () => {
    const dune = about({ details: { year: "2021" } });
    expect(about({ title: " dune ", details: { year: "2021-10-22" } })).toBe(dune);
    expect(about({ details: { year: "1984" } })).not.toBe(dune);
    expect(about({ type: "book", details: { year: "2021" } })).not.toBe(dune);
  });

  it("tells books apart by their author, and places by their town", () => {
    const book = (author: string) => about({ type: "book", title: "Emma", details: { author } });
    expect(book("Jane Austen")).toBe(book("Jane Austen "));
    expect(book("Jane Austen")).not.toBe(book("Alexander McCall Smith"));
    const cafe = (city: string) =>
      about({ type: "place", title: "Café Central", details: { city } });
    expect(cafe("Vienna")).not.toBe(cafe("Lisbon"));
  });

  it("knows a link by its address, and a quote by its words", () => {
    const page = { type: "article", sourceUrl: "https://example.com/a" } as const;
    expect(about({ ...page, title: "One" })).toBe(about({ ...page, title: "Two" }));
    expect(about(page)).not.toBe(about({ ...page, sourceUrl: "https://example.com/b" }));
    const quote = { type: "quote", title: "On attention" } as const;
    expect(about({ ...quote, description: "Attention is generosity." })).not.toBe(
      about({ ...quote, description: "Attention is a habit." }),
    );
  });
});

describe("a post in words", () => {
  it("only says somebody did something when they chose to say so", () => {
    expect(whatTheyDid("movie", "completed", oneOf("movie"))).toBe("watched a movie");
    expect(whatTheyDid("movie", null, oneOf("movie"))).toBe("shared a movie");
    expect(whatTheyDid("place", null)).toBe("shared this");
  });

  it("uses the right article", () => {
    expect(oneOf("article")).toBe("an article");
    expect(oneOf("tv_show")).toBe("a TV show");
    expect(oneOf("recipe")).toBe("a recipe");
  });

  it("folds long reviews, not short ones", () => {
    expect(isLong("Go before nine. Two each, minimum.")).toBe(false);
    expect(isLong("A sentence about it. ".repeat(40))).toBe(true);
    expect(isLong("one\n".repeat(12))).toBe(true);
  });
});

describe("where the next page of Discover starts", () => {
  it("reads back what it was given", () => {
    const asOf = "2026-12-24T10:00:00.000Z";
    expect(parsePosition(`24|${asOf}`)).toEqual({ offset: 24, asOf });
  });

  it("starts over for anything else", () => {
    for (const value of [null, undefined, "", "24", "24|", "x|2026-12-24", "-3|2026-12-24"]) {
      expect(parsePosition(value)).toBeNull();
    }
    expect(parsePosition("99999|2026-12-24T10:00:00Z")).toBeNull();
    expect(parsePosition("12|'; drop table items")).toBeNull();
  });
});
