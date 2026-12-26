import { describe, expect, it } from "vitest";
import { aboutKey, readAddress, type Work } from "./address";

describe("what a page's address says about which work it's about", () => {
  it.each([
    ["https://en.wikipedia.org/wiki/Spirited_Away", { page: "Spirited Away" }],
    ["https://en.m.wikipedia.org/wiki/Am%C3%A9lie#Cast", { page: "Amélie" }],
    ["https://www.imdb.com/title/tt0245429/?ref_=fn", { property: "P345", value: "tt0245429" }],
    ["https://m.imdb.com/title/tt0245429/", { property: "P345", value: "tt0245429" }],
    ["https://www.netflix.com/title/60023642", { property: "P1874", value: "60023642" }],
    ["https://www.themoviedb.org/movie/129-spirited-away", { property: "P4947", value: "129" }],
    ["https://www.themoviedb.org/tv/1396-breaking-bad", { property: "P4983", value: "1396" }],
    ["https://letterboxd.com/film/spirited-away/", { property: "P6127", value: "spirited-away" }],
    ["https://www.rottentomatoes.com/m/amelie", { property: "P1258", value: "m/amelie" }],
    [
      "https://www.metacritic.com/game/outer-wilds/",
      { property: "P1712", value: "game/outer-wilds" },
    ],
    [
      "https://store.steampowered.com/app/753640/Outer_Wilds/",
      { property: "P1733", value: "753640" },
    ],
    ["https://www.tvmaze.com/shows/169/breaking-bad", { show: "169" }],
    ["https://openlibrary.org/works/OL20893680W/Piranesi", { book: "OL20893680W" }],
  ])("%s", (url, address) => {
    expect(readAddress(url)).toEqual(address);
  });

  it("is nothing for any other page", () => {
    for (const url of [
      null,
      "",
      "Spirited Away",
      "https://example.org/title/tt0245429",
      "https://notimdb.com/title/tt0245429",
      "https://www.imdb.com/name/nm0594503/",
      "https://en.wikipedia.org/wiki/",
      // Its pages have other names than the ones in English.
      "https://fr.wikipedia.org/wiki/Le_Voyage_de_Chihiro",
    ]) {
      expect(readAddress(url)).toBeNull();
    }
  });

  it("reads one that was written wrong", () => {
    expect(readAddress("https://en.wikipedia.org/wiki/100%_Wolf")).toEqual({ page: "100% Wolf" });
  });
});

describe("telling two works apart", () => {
  const work: Work = {
    type: "movie",
    title: "Amélie",
    url: "https://en.wikipedia.org/wiki/Am%C3%A9lie",
    details: { year: "2001" },
  };

  it("goes by the address when that says it, whatever it's called", () => {
    expect(aboutKey({ ...work, title: "Le fabuleux destin" })).toBe(aboutKey(work));
    expect(aboutKey({ ...work, url: "https://en.wikipedia.org/wiki/Delicatessen" })).not.toBe(
      aboutKey(work),
    );
  });

  it("goes by name, year and author otherwise", () => {
    const byHand = { ...work, url: null };
    const review = { ...work, url: "https://example.org/a-review" };
    expect(aboutKey(review)).toBe(aboutKey(byHand));
    expect(aboutKey({ ...byHand, details: { year: "2002" } })).not.toBe(aboutKey(byHand));
    expect(aboutKey({ ...byHand, type: "book" })).not.toBe(aboutKey(byHand));
  });
});
