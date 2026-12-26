import { describe, expect, it } from "vitest";
import { genresOf, likeness, rankAlike, type Trait } from "./alike";

const save = (id: string, some: Partial<Trait> = {}): Trait => ({
  id,
  type: "article",
  genres: [],
  tags: [],
  collections: [],
  ...some,
});

describe("what goes with a save", () => {
  const film = save("film", {
    type: "movie",
    genres: ["fantasy"],
    tags: ["t1"],
    collections: ["c1"],
  });

  it("puts what's in the same collection or has the same tag before what's only the same kind", () => {
    const others = [
      save("recipe", { type: "recipe" }),
      save("other film", { type: "movie" }),
      save("tagged article", { tags: ["t1"] }),
      save("same collection", { type: "movie", collections: ["c1"] }),
      save("same genre", { type: "tv_show", genres: ["fantasy"] }),
    ];
    expect(rankAlike(film, others)).toEqual([
      "same collection",
      "tagged article",
      "other film",
      "same genre",
      "recipe",
    ]);
  });

  it("keeps the newest first where nothing else tells them apart", () => {
    const others = ["a", "b", "c"].map((id) => save(id, { type: "movie" }));
    expect(rankAlike(film, others)).toEqual(["a", "b", "c"]);
  });

  it("fills up with a few others, but only a few", () => {
    const strangers = Array.from({ length: 40 }, (_, i) => save(`s${i}`, { type: "recipe" }));
    expect(rankAlike(film, strangers)).toHaveLength(12);
    const films = Array.from({ length: 40 }, (_, i) => save(`f${i}`, { type: "movie" }));
    expect(rankAlike(film, [...strangers, ...films])).toHaveLength(24);
    expect(rankAlike(film, [...strangers, ...films])[0]).toBe("f0");
  });

  it("doesn't count one shared thing for more than it is", () => {
    const many = ["a", "b", "c", "d"];
    expect(likeness(save("x", { tags: many }), save("y", { tags: many }))).toBe(3 + 8);
    expect(likeness(save("x", { type: "place" }), save("y", { type: "game" }))).toBe(0);
  });

  it("reads genres however they're written", () => {
    expect(genresOf("Fantasy, Children's ,")).toEqual(["fantasy", "children's"]);
    expect(genresOf(null)).toEqual([]);
  });
});
