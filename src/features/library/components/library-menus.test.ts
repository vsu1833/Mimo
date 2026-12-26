import { describe, expect, it, vi } from "vitest";
import type { MenuEntry } from "@/components/ui/menu";
import { defaultListParams, parseListParams } from "@/features/library/query";
import { getLibrarySection, type LibrarySectionId } from "@/features/library/sections";
import { typeMenu } from "./library-menus";

vi.mock("next/navigation", () => ({ usePathname: () => "/saved" }));

const menuOn = (
  id: LibrarySectionId,
  query: Record<string, string> = {},
  counts: Parameters<typeof typeMenu>[2] = {},
) => {
  const { label, items } = typeMenu(getLibrarySection(id), parseListParams(query), counts);
  const entries = items.filter(
    (entry): entry is Extract<MenuEntry, { href?: unknown }> => "href" in entry,
  );
  return {
    label,
    entries,
    names: entries.map((entry) => entry.label),
    hrefOf: (name: string) => entries.find((entry) => entry.label === name)?.href,
    current: entries.filter((entry) => entry.current).map((entry) => entry.label),
  };
};

describe("the menu on a shelf", () => {
  it("leads to every other shelf and the library itself, and to nothing else", () => {
    for (const id of ["movies", "tv-shows", "books", "games", "places", "recipes"] as const) {
      const { names, label, current } = menuOn(id, {}, { article: 4 });
      expect(names).toEqual([
        "My Library",
        "Movies",
        "TV shows",
        "Books",
        "Games",
        "Places",
        "Recipes",
      ]);
      expect(label).toBe(getLibrarySection(id).label);
      expect(current).toEqual([label]);
    }
  });

  it("keeps the search and filters that fit anywhere, and leaves the rest behind", () => {
    const tag = "0b9f6c1e-4d6a-4f0e-9a55-1d1f6f1f0a01";
    const movies = menuOn("movies", {
      q: "dune",
      tags: tag,
      fav: "1",
      saved: "30",
      genre: "Drama",
      progress: "done",
      rated: "4",
      sort: "year",
      page: "3",
    });
    const kept = `q=dune&tags=${tag}&fav=1&saved=30`;
    expect(movies.hrefOf("Books")).toBe(`/library/books?${kept}&sort=year`);
    expect(movies.hrefOf("Places")).toBe(`/library/places?${kept}`);
    // The overview has nothing to filter.
    expect(movies.hrefOf("My Library")).toBe("/library");
  });
});

describe("the menu on what was saved", () => {
  const KINDS = [
    "Articles",
    "Videos",
    "Social posts",
    "Websites",
    "Images",
    "Documents",
    "Notes & quotes",
  ];

  it("leads from every kind to every other, empty or not", () => {
    for (const id of ["saved", "articles", "videos", "social", "notes"] as const) {
      const { names, label, current } = menuOn(id);
      expect(names).toEqual(["All types", ...KINDS]);
      expect(label).toBe(id === "saved" ? "All types" : getLibrarySection(id).label);
      expect(current).toEqual([label]);
    }
  });

  it("says how many there are, notes and quotes together", () => {
    const { entries } = menuOn("videos", {}, { video: 9, note: 2, quote: 3 });
    const hints = Object.fromEntries(entries.map(({ label, hint }) => [label, hint]));
    expect(hints).toMatchObject({ Videos: "9", "Notes & quotes": "5", Images: undefined });
  });

  it("narrows it to kinds without a page of their own, like a recipe's link", () => {
    const { label, current, hrefOf, names } = menuOn("saved", { type: "product" }, { recipe: 2 });
    expect(label).toBe("Products");
    expect(current).toEqual(["Products"]);
    expect(hrefOf("Recipes")).toBe("/saved?type=recipe");
    expect(names).not.toContain("Events");
    // An old link to everything of a kind that does have one still says what it shows.
    expect(menuOn("saved", { type: "quote" })).toMatchObject({
      label: "Notes & quotes",
      current: ["Notes & quotes"],
    });
  });

  it("keeps the order things are in", () => {
    expect(defaultListParams.sort).toBe("recent");
    expect(menuOn("saved", { sort: "title" }).hrefOf("Images")).toBe("/saved/images?sort=title");
    expect(menuOn("notes", { sort: "title" }).hrefOf("All types")).toBe("/saved?sort=title");
  });
});
