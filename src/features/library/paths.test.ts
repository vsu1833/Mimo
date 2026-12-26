import { describe, expect, it } from "vitest";
import { itemHref, shelfHref } from "./item-href";
import { movedAddress } from "./paths";
import { getLibrarySection, librarySections } from "./sections";

const moved = (address: string) => {
  const { pathname, searchParams } = new URL(address, "http://x");
  return movedAddress(pathname, searchParams);
};

describe("addresses from before Saved and My Library were two places", () => {
  it("lead to where that list is now, searched and filtered the same", () => {
    expect(moved("/library/videos")).toBe("/saved/videos");
    expect(moved("/library/notes?q=lemon&sort=title")).toBe("/saved/notes?q=lemon&sort=title");
    expect(moved("/library?type=article&fav=1")).toBe("/saved?type=article&fav=1");
    expect(moved("/library?item=42")).toBe("/saved/42");
    expect(moved("/saved?item=42&edit=1")).toBe("/saved/42");
    expect(moved("/library/favorites?item=42")).toBe("/saved/42");
    expect(moved("/library/videos?item=42")).toBe("/saved/42");
    expect(moved("/saved?item=../login")).toBe("/saved/..%2Flogin");
    expect(moved("/library?q=dune")).toBe("/search?q=dune");
    expect(moved("/library?tags=1,2&sort=title")).toBe("/search?tags=1%2C2&sort=title");
  });

  it("lead to the shelf when they asked for what's on one", () => {
    expect(moved("/library?type=movie&progress=done&q=nolan")).toBe(
      "/library/movies?progress=done&q=nolan",
    );
    expect(moved("/library?type=place")).toBe("/library/places");
  });

  it("lead to the collection itself, now that its public page isn't something apart", () => {
    expect(moved("/profile/collections")).toBe("/library/collections");
    expect(moved("/profile/collections/42")).toBe("/library/collections/42/arrange");
    expect(moved("/profile/collections/42?view=preview")).toBe(
      "/library/collections/42/arrange?view=preview",
    );
  });

  it("leave everything that still is what it was alone", () => {
    for (const still of [
      "/library",
      // What Next adds to its own requests isn't a filter.
      "/library?_rsc=1ab",
      "/library/movies?progress=want",
      "/library/books/42",
      "/library/collections/42?q=x",
      "/library/collections/42/arrange",
      // Public links are the ones people have shared.
      "/collections/cafes-1a2b3c4d",
      "/profile/maps/42",
      "/profile?tab=collections",
      "/library/trash",
      "/saved?q=x",
      "/search",
      "/explore?q=x",
    ]) {
      expect(moved(still), still).toBeNull();
    }
  });
});

describe("where things are", () => {
  it("is a page on their shelf, or among what was saved", () => {
    expect(itemHref("movie", "7")).toBe("/library/movies/7");
    expect(itemHref("article", "7")).toBe("/saved/7");
    expect(itemHref("note", "7")).toBe("/saved/7");
  });

  it("agrees with the lists themselves", () => {
    for (const section of librarySections.filter(({ space }) => space === "library")) {
      const [type] = section.scope!.types!;
      expect(shelfHref(type as "movie")).toBe(section.href);
      expect(section.tracker, section.id).toBeDefined();
    }
    for (const { scope, id } of librarySections.filter(({ space }) => space === "saved")) {
      expect(scope?.captured, id).toBe(true);
    }
    expect(getLibrarySection("all").scope).toEqual({ state: "active" });
  });
});
