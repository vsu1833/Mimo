import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FoundPlace } from "@/features/places/search/types";
import { FIND_TYPES, rankTogether, suggestAll, suggestSpots } from "./suggest";
import type { FindType, Suggestion } from "./types";

const item = (type: FindType, title: string, subtitle: string | null = null, known = 0) =>
  ({
    key: `${type}:${title}`,
    type,
    title,
    subtitle,
    imageUrl: null,
    known,
    found: {},
  }) as Suggestion;
const titles = (items: Suggestion[]) => items.map(({ key }) => key);

describe("suggestions of every type together", () => {
  it("puts exact titles first, then the usual order of types", () => {
    expect(
      titles(
        rankTogether("dune", [
          [item("place", "Dune")],
          [item("movie", "Dune: Part Two"), item("movie", "Dune")],
          [item("book", "Dune", "Frank Herbert"), item("book", "Children of Dune")],
          [item("game", "Unrelated")],
        ]),
      ),
    ).toEqual([
      "movie:Dune",
      "book:Dune",
      "place:Dune",
      "movie:Dune: Part Two",
      "book:Children of Dune",
    ]);
  });

  it("puts what's well known before what merely has the name", () => {
    expect(
      titles(
        rankTogether("the crown", [
          [
            item("place", "The Crown", "Pub · Richmond", 0.1),
            item("place", "The Crown", null, 0.1),
          ],
          [item("movie", "The Crown Jewels", "2011 Swedish film")],
          [item("tv_show", "The Crown", "2016 · Netflix", 0.98)],
        ]),
      )[0],
    ).toBe("tv_show:The Crown");
    expect(
      titles(
        rankTogether("harry potter", [
          [item("place", "harry potter", "Clothes · Badiadka", 0.1)],
          [item("movie", "Harry Potter and the Philosopher's Stone", null, 1)],
          [item("book", "Harry Potter and the Philosopher's Stone", null, 1)],
        ]),
      ).map((key) => key.split(":")[0]),
    ).toEqual(["movie", "book", "place"]);
  });

  it("leaves half-fitting answers out once something clearly fits", () => {
    const hostel = item("place", "Silver 3 Hostel", "Idi-Iroko Road, Ota");
    expect(titles(rankTogether("3 idi", [[item("movie", "3 Idiots")], [hostel]]))).toEqual([
      "movie:3 Idiots",
    ]);
    expect(rankTogether("3 idi", [[hostel]])).toHaveLength(1);
  });

  it("doesn't let one type fill the top", () => {
    expect(
      titles(
        rankTogether("piran", [
          [item("place", "Piran", "Erbil"), item("place", "Piran", "Kermanshah")],
          [item("movie", "Piranha 3D"), item("movie", "Piranha")],
          [item("book", "Piranesi", "Susanna Clarke")],
        ]),
      ),
    ).toEqual(["place:Piran", "movie:Piranha 3D", "book:Piranesi", "place:Piran", "movie:Piranha"]);
  });

  it("shows only a few of each", () => {
    const many = Array.from({ length: 9 }, (_, i) => item("movie", `Dark ${i}`));
    expect(rankTogether("dark", [many])).toHaveLength(3);
  });
});

describe("suggestions of places", () => {
  const signal = new AbortController().signal;
  const spot = (name: string, known: number) =>
    ({
      key: name,
      name,
      category: null,
      address: null,
      city: null,
      region: null,
      known,
    }) as FoundPlace;
  const copies = [
    item("place", "Eifel tower", "Ukraine", 0.1),
    item("place", "Mini eifel tower", null, 0.6),
  ];

  it("puts the famous place first when its name was misspelt", async () => {
    const shown: string[][] = [];
    const all = await suggestSpots(
      "eifel tower",
      signal,
      (items) => shown.push(titles(items)),
      async () => copies,
      async () => [spot("Eiffel Tower", 0.6), spot("Eiffel Tower Bistro", 0.1)],
    );
    // What was found is there meanwhile.
    expect(shown).toEqual([["place:Eifel tower", "place:Mini eifel tower"]]);
    expect(titles(all)).toEqual(["place:Eiffel Tower", ...titles(copies)]);
  });

  it("asks nobody else when it's spelled right, and manages without an answer", async () => {
    const meant = vi.fn(async (): Promise<FoundPlace[]> => Promise.reject(new Error("busy")));
    const right = [item("place", "Taj Mahal", "Agra", 0.6)];
    expect(
      await suggestSpots(
        "taj mahal",
        signal,
        () => {},
        async () => right,
        meant,
      ),
    ).toBe(right);
    expect(
      await suggestSpots(
        "zorblat",
        signal,
        () => {},
        async () => [],
        meant,
      ),
    ).toEqual([]);
    expect(meant).not.toHaveBeenCalled();
    expect(
      await suggestSpots(
        "eifel tower",
        signal,
        () => {},
        async () => copies,
        meant,
      ),
    ).toEqual(copies);
  });
});

describe("asking every source at once", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** Each type answers after its own time. */
  const sources =
    (answers: Partial<Record<FindType, [number, Suggestion[] | Error]>>) =>
    async (type: FindType) => {
      const [after, answer] = answers[type] ?? [10, []];
      await new Promise((done) => setTimeout(done, after));
      if (answer instanceof Error) throw answer;
      return answer;
    };
  const run = (query: string, ask: ReturnType<typeof sources>) => {
    const seen: [string[], string | null | undefined][] = [];
    const done = suggestAll(
      query,
      new AbortController().signal,
      (items, note) => seen.push([titles(items), note]),
      (type) => type,
      ask,
    );
    done.catch(() => {});
    return { seen, done };
  };

  it("gives something well known its place, even when it comes late", async () => {
    const { seen, done } = run(
      "the crown",
      sources({
        place: [100, [item("place", "The Crown", "Pub · Richmond", 0.1)]],
        movie: [200, [item("movie", "The Crown Jewels", "2011 Swedish film")]],
        tv_show: [2000, [item("tv_show", "The Crown", "2016 · Netflix", 0.98)]],
        book: [3000, [item("book", "The Crown", "Nancy Bilyeau", 0.4)]],
      }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen.at(-1)?.[0]).toEqual(["place:The Crown", "movie:The Crown Jewels"]);
    await vi.advanceTimersByTimeAsync(1100);
    expect(seen.at(-1)?.[0]).toEqual([
      "tv_show:The Crown",
      "place:The Crown",
      "movie:The Crown Jewels",
    ]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(titles(await done).at(-1)).toBe("book:The Crown");
  });

  it("gathers the quick ones, and adds a slow one at the end", async () => {
    const { seen, done } = run(
      "dune",
      sources({
        movie: [200, [item("movie", "Dune: Part Two", null, 1)]],
        game: [100, [item("game", "Dune II", null, 0.5)]],
        book: [4000, [item("book", "Dune")]],
      }),
    );
    await vi.advanceTimersByTimeAsync(500);
    expect(seen).toEqual([[["movie:Dune: Part Two", "game:Dune II"], "Still looking for book…"]]);
    await vi.advanceTimersByTimeAsync(4000);
    // It fits better, but little says it's what's meant: nothing moves for it.
    expect(titles(await done)).toEqual(["movie:Dune: Part Two", "game:Dune II", "book:Dune"]);
    expect(seen.at(-1)?.[1]).toBeNull();
  });

  it("waits a little longer while nothing well known fits", async () => {
    const { seen, done } = run(
      "circe",
      sources({
        movie: [200, [item("movie", "Circe", "1964 film")]],
        place: [150, [item("place", "Circe", "Camp site", 0.1)]],
        book: [650, [item("book", "Circe", "Madeline Miller · 2018", 0.8)]],
        recipe: [3000, []],
      }),
    );
    await vi.advanceTimersByTimeAsync(600);
    expect(seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(seen.at(-1)?.[0]).toEqual(["book:Circe", "place:Circe", "movie:Circe"]);
    await vi.advanceTimersByTimeAsync(3000);
    await done;
  });

  it("doesn't wait for ever", async () => {
    const { seen, done } = run(
      "corner",
      sources({
        place: [100, [item("place", "Martin's Corner", "Restaurant · Goa", 0.1)]],
        book: [9000, []],
      }),
    );
    await vi.advanceTimersByTimeAsync(750);
    expect(seen.at(-1)?.[0]).toEqual(["place:Martin's Corner"]);
    await vi.advanceTimersByTimeAsync(9000);
    await done;
  });

  it("shows nothing once something else is typed", async () => {
    const stop = new AbortController();
    const show = vi.fn();
    const ask = sources({ movie: [50, [item("movie", "Dune", null, 1)]], book: [900, []] });
    const done = suggestAll("dune", stop.signal, show, (type) => type, ask);
    await vi.advanceTimersByTimeAsync(100);
    stop.abort();
    await vi.advanceTimersByTimeAsync(500);
    expect(show).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    await done;
  });

  it("says which source didn't answer, and fails only when none did", async () => {
    const some = run(
      "dune",
      sources({ movie: [50, [item("movie", "Dune")]], book: [60, new Error("down")] }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(titles(await some.done)).toEqual(["movie:Dune"]);
    expect(some.seen.at(-1)?.[1]).toBe("No answer for book. The rest is here.");

    const down = new Error("down");
    const none = run(
      "dune",
      sources(Object.fromEntries(FIND_TYPES.map((type) => [type, [20, down]]))),
    );
    await vi.advanceTimersByTimeAsync(1000);
    await expect(none.done).rejects.toBe(down);
  });

  it("shows what the sources made of it when nothing looks like it", async () => {
    const { done } = run("qwerty", sources({ movie: [50, [item("movie", "Something Else")]] }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(titles(await done)).toEqual(["movie:Something Else"]);
  });
});
