import { describe, expect, it } from "vitest";
import { defaultListParams, matchesList } from "./query";
import { LONG_TYPES, shelfSummary } from "./shelves";
import type { LibraryItem } from "./types";

const counts = (planned: number, current: number, finished: number) => ({
  total: planned + current + finished,
  planned,
  current,
  finished,
});

describe("what a shelf says is on it", () => {
  it("is said in its own words, leaving out what there's none of", () => {
    expect(shelfSummary("book", counts(5, 2, 19))).toBe("2 reading · 5 to read · 19 finished");
    expect(shelfSummary("game", counts(0, 0, 3))).toBe("3 finished");
    expect(shelfSummary("place", counts(4, 0, 1))).toBe("4 to visit · 1 visited");
    expect(shelfSummary("recipe", counts(0, 0, 0))).toBe("");
  });

  it("counts a film that was once being watched as still to watch", () => {
    expect(shelfSummary("movie", counts(3, 1, 2))).toBe("4 to watch · 2 watched");
  });

  it("knows what someone can be in the middle of", () => {
    expect(LONG_TYPES).toEqual(["tv_show", "book", "game"]);
  });
});

describe("Saved and My Library", () => {
  const item = (type: LibraryItem["type"], origin: LibraryItem["origin"]) =>
    ({ type, origin, tags: [], metadata: {}, favorite: false }) as unknown as LibraryItem;
  const saved = (one: LibraryItem) =>
    matchesList(one, { state: "active", captured: true }, defaultListParams);

  it("share only what was captured and has a shelf", () => {
    expect(saved(item("article", "link"))).toBe(true);
    expect(saved(item("note", "written"))).toBe(true);
    expect(saved(item("recipe", "link"))).toBe(true);
    expect(saved(item("recipe", "library"))).toBe(false);
    expect(saved(item("movie", "library"))).toBe(false);
  });
});
