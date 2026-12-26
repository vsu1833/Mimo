import { describe, expect, it } from "vitest";
import { NOTHING_KNOWN, type About } from "@/features/lookup/about/types";
import { castOf } from "./components/about-parts";
import { mediaFacts } from "./facts";

const about = (some: Partial<About>): About => ({ ...NOTHING_KNOWN, ...some });
const texts = (facts: ReturnType<typeof mediaFacts>) => facts.rows.map(({ text }) => text);

describe("what's said about a film, show, book or game", () => {
  it("joins what's kept with it and what the sources add", () => {
    const facts = mediaFacts(
      "movie",
      {
        year: "2001",
        director: "Hayao Miyazaki",
        genre: "Animation, Fantasy",
        runtime: "2 hr 5 min",
      },
      about({
        released: "2001-07-20",
        scores: [
          { by: "IMDb", score: "8.6" },
          { by: "Metacritic", score: "96" },
        ],
        links: [{ name: "IMDb", url: "https://www.imdb.com/title/tt0245429/" }],
      }),
      { name: "Wikipedia", url: "https://en.wikipedia.org/wiki/Spirited_Away" },
    );
    expect(facts.brief).toEqual(["2001", "Animation", "IMDb 8.6", "2 hr 5 min"]);
    expect(texts(facts)).toEqual([
      "Released on Jul 20, 2001",
      "Directed by Hayao Miyazaki",
      "8.6 on IMDb, 96 on Metacritic",
      "IMDb",
      "Wikipedia",
    ]);
    expect(facts.genres).toEqual(["Animation", "Fantasy"]);
  });

  it("goes by the year someone corrected, not by the source's day", () => {
    const facts = mediaFacts("movie", { year: "1999" }, about({ released: "2001-07-20" }), null);
    expect(facts.brief).toEqual(["1999"]);
    expect(texts(facts)).toEqual(["Released in 1999"]);
  });

  it("loses nothing that's kept with a book", () => {
    const facts = mediaFacts(
      "book",
      {
        author: "Susanna Clarke",
        publisher: "Bloomsbury",
        year: "2020",
        pages: "272",
        isbn: "9781635575637",
        genre: "Fantasy",
      },
      null,
      null,
    );
    expect(facts.brief).toEqual(["Susanna Clarke", "2020", "Fantasy"]);
    expect(texts(facts)).toEqual([
      "Written by Susanna Clarke",
      "Published by Bloomsbury, 2020",
      "272 pages",
      "ISBN 9781635575637",
    ]);
  });

  it("says when a show or a game came out even without a day", () => {
    expect(texts(mediaFacts("tv_show", { year: "2017", seasons: "3" }, null, null))).toEqual([
      "First shown in 2017",
    ]);
    expect(mediaFacts("tv_show", { seasons: "1" }, null, null).brief).toEqual(["1 season"]);
    expect(
      texts(mediaFacts("game", { platform: "PC, Mac", developer: "Mobius" }, null, null)),
    ).toEqual(["Developed by Mobius", "For PC, Mac"]);
  });

  it("has nothing to say when nothing is known", () => {
    expect(mediaFacts("movie", {}, null, null)).toEqual({ brief: [], rows: [], genres: [] });
  });
});

describe("who's in it", () => {
  const people = [
    { name: "Rumi Hiiragi", role: "Chihiro", photo: null, url: null },
    { name: "Miyu Irino", role: "Haku", photo: null, url: null },
  ];
  it("keeps the names someone wrote, with what's known about them", () => {
    expect(castOf("My cousin, miyu irino", people).map(({ name, role }) => [name, role])).toEqual([
      ["My cousin", null],
      ["Miyu Irino", "Haku"],
      ["Rumi Hiiragi", "Chihiro"],
    ]);
  });
  it("is the source's list without any", () => {
    expect(castOf(null, people)).toEqual(people);
    expect(castOf("", [])).toEqual([]);
  });
});
