import { describe, expect, it, vi } from "vitest";
import type { GetJson } from "../types";
import { bookTerms, openLibrary, usualName } from "./open-library";

/** Answers each kind of question with its own books, the way Open Library does. */
function library({
  own = [],
  translated = [],
  english = [],
  anywhere = [],
}: {
  own?: unknown[];
  translated?: unknown[] | Error;
  english?: unknown[];
  anywhere?: unknown[];
}) {
  const asked: string[] = [];
  const get = vi.fn(async (url: string) => {
    const params = new URL(url).searchParams;
    asked.push(params.get("q") ?? url);
    if (params.get("q")?.startsWith("work_title:")) return { docs: own };
    if (params.get("q")?.startsWith("key:")) return { docs: english };
    if (params.get("q")?.startsWith("(")) return { docs: anywhere };
    if (translated instanceof Error) throw translated;
    return { docs: translated };
  });
  return { get: get as unknown as GetJson, asked };
}

const circe = {
  key: "/works/OL19356256W",
  title: "Circe",
  author_name: ["Madeline Miller"],
  first_publish_year: 2018,
  readinglog_count: 1208,
  cover_i: 8739161,
};

const alchemist = {
  key: "/works/OL45804W",
  title: "O Alquimista",
  author_name: ["Paulo Coelho"],
  first_publish_year: 1988,
  readinglog_count: 21000,
  cover_i: 7414780,
  editions: {
    docs: [
      { key: "/books/OL7288233M", title: "The Alchemist", cover_i: 15271736, language: ["eng"] },
    ],
  },
};

const titles = async (query: string, books: Parameters<typeof library>[0]) =>
  (await openLibrary.search(query, library(books).get)).map(({ title }) => title);

describe("bookTerms", () => {
  it("asks for the last word whole as well as unfinished", () => {
    // "circe*" alone misses Circe: the index keeps it as "circ".
    expect(bookTerms("Circe")).toBe("((circe OR circe*))");
    expect(bookTerms("Project Hail Mary")).toBe("(project hail (mary OR mary*))");
  });

  it("leaves a last word of a letter or two for ranking", () => {
    expect(bookTerms("the midnight l")).toBe("(the midnight)");
    expect(bookTerms("it")).toBe("(it)");
  });
});

describe("searching for books", () => {
  /** Knows books by their own titles, and never answers about translations. */
  const slow = ((url: string) =>
    new URL(url).searchParams.get("q")?.startsWith("work_title:")
      ? Promise.resolve({ docs: [circe] })
      : new Promise(() => {})) as unknown as GetJson;

  it("answers at once when a well-known book has exactly that title", async () => {
    expect(await openLibrary.search("circe", slow)).toEqual([
      {
        ref: "OL19356256W",
        title: "Circe",
        subtitle: "Madeline Miller · 2018",
        imageUrl: "https://covers.openlibrary.org/b/id/8739161-M.jpg",
        known: expect.closeTo(0.84),
      },
    ]);
  });

  it("doesn't wait long for translations once a well-known book fits", async () => {
    vi.useFakeTimers();
    const search = openLibrary.search("circ", slow);
    await vi.advanceTimersByTimeAsync(1200);
    vi.useRealTimers();
    expect((await search).map(({ title }) => title)).toEqual(["Circe"]);
  });

  it("finds a translated book by the title it's known by", async () => {
    const other = {
      key: "/works/OL1W",
      title: "The Alchemist, 1612",
      author_name: ["Ben Jonson"],
      readinglog_count: 768,
    };
    const { get } = library({ own: [other], translated: [alchemist] });
    const [first] = await openLibrary.search("the alchemist", get);
    expect(first).toEqual({
      ref: "OL45804W/OL7288233M",
      title: "The Alchemist",
      subtitle: "Paulo Coelho · 1988",
      imageUrl: "https://covers.openlibrary.org/b/id/15271736-M.jpg",
      known: 1,
    });
  });

  it("isn't misled by who reads a book aloud, or where it was discussed", async () => {
    const by = (author: string, others: string[]) => ({
      ...circe,
      key: `/works/${author}`,
      title: `Something by ${author}`,
      author_name: [author],
      author_alternative_name: others,
    });
    const answers = {
      own: [
        by("Neal Stephenson", ["Simon Prebble, Kevin Pariseau, Neal Stephenson"]),
        by("Martin Heidegger", ["Heidegger 1919-1929. Colloque (1994 Paris, France)"]),
        by("B.A. Paris", []),
        by("Fyodor Dostoevsky", ["Dostoevskiĭ, Fedor, 1821-1881.", "Parisov, Fedor, 1821-1881."]),
      ],
    };
    expect(await titles("paris", answers)).toEqual([
      "Something by B.A. Paris",
      "Something by Fyodor Dostoevsky",
    ]);
  });

  it("doesn't take one word for a foreign title of a famous book", async () => {
    const cities = {
      ...alchemist,
      title: "A Tale of Two Cities",
      author_name: ["Charles Dickens"],
      editions: {
        docs: [{ key: "/books/OL5M", title: "Paris et Londres en 1793", language: ["fre"] }],
      },
    };
    const apartment = { ...circe, title: "The Paris Apartment", author_name: ["Lucy Foley"] };
    const answers = { own: [apartment], translated: [cities] };
    expect(await titles("paris", answers)).toEqual([
      "The Paris Apartment",
      "Paris et Londres en 1793",
    ]);
    expect((await titles("paris et lon", answers))[0]).toBe("Paris et Londres en 1793");
  });

  it("takes the half of a double title that was typed", async () => {
    const prince = {
      ...alchemist,
      title: "Le petit prince",
      editions: {
        docs: [
          { key: "/books/OL2M", title: "El Principito / The Little Prince", language: ["spa"] },
        ],
      },
    };
    expect(await titles("the little prince", { translated: [prince] })).toEqual([
      "The Little Prince",
    ]);
  });

  it("gives a title without capitals its capitals", async () => {
    const tattoo = {
      ...alchemist,
      title: "Män som hatar kvinnor",
      editions: { docs: [{ key: "/books/OL3M", title: "the girl with the dragon tattoo" }] },
    };
    expect(await titles("the girl with the dragon", { translated: [tattoo] })).toEqual([
      "The Girl with the Dragon Tattoo",
    ]);
  });

  it("names an author in letters that can be read, and finds them by that", async () => {
    const kafka = {
      key: "/works/OL4W",
      title: "海辺のカフカ",
      author_name: ["村上春樹"],
      author_alternative_name: [
        "MURAKAMI Haruki",
        "Haruki Murakami",
        "Харуки Мураками",
        "MURAKAMI",
      ],
      first_publish_year: 2002,
      readinglog_count: 900,
      editions: {
        docs: [{ key: "/books/OL5M", title: "Murakami Haruki henshūchō", language: ["jpn"] }],
      },
    };
    const { get } = library({ translated: [kafka] });
    // Not the title of a Japanese edition that happens to have the name in it.
    expect(await openLibrary.search("murakami", get)).toMatchObject([
      { ref: "OL4W", title: "海辺のカフカ", subtitle: "Haruki Murakami · 2002" },
    ]);
  });

  it("lists an author's books by their English titles where there are any", async () => {
    const book = (n: number, title: string, edition?: string) => ({
      key: `/works/OL${n}W`,
      title,
      author_name: ["村上春樹"],
      author_alternative_name: ["Haruki Murakami", "Murakami, Haruki"],
      readinglog_count: 100 - n,
      ...(edition && {
        editions: { docs: [{ key: `/books/OL${n}M`, title: edition, language: ["eng"] }] },
      }),
    });
    const { get, asked } = library({
      own: [book(1, "海辺のカフカ"), book(2, "1Q84"), book(3, "若い読者のための短編小説案内")],
      english: [book(1, "海辺のカフカ", "Kafka on the Shore"), book(2, "1Q84", "1Q84 (box set)")],
    });
    const found = await openLibrary.search("murakami", get);
    expect(found.map(({ ref, title }) => [ref, title])).toEqual([
      ["OL1W/OL1M", "Kafka on the Shore"],
      ["OL2W", "1Q84"],
      ["OL3W", "若い読者のための短編小説案内"],
    ]);
    expect(asked.at(-1)).toBe(
      'key:("/works/OL1W" OR "/works/OL2W" OR "/works/OL3W") AND language:eng',
    );
  });

  it("keeps a listed title that's English already", async () => {
    const none = {
      key: "/works/OL30W",
      title: "And Then There Were None",
      author_name: ["Agatha Christie"],
      editions: { docs: [{ key: "/books/OL30M", title: "Ten Little Indians", language: ["eng"] }] },
    };
    expect(await titles("agatha christie", { own: [none], english: [none] })).toEqual([
      "And Then There Were None",
    ]);
  });

  it("isn't misled by an edition with the author's name in its title", async () => {
    const pride = {
      key: "/works/OL31W",
      title: "Pride and Prejudice",
      author_name: ["Jane Austen"],
      editions: { docs: [{ key: "/books/OL31M", title: "The Novels of Jane Austen" }] },
    };
    expect(await titles("austen", { translated: [pride] })).toEqual(["Pride and Prejudice"]);
  });

  it("puts an author's well-known books before little-known ones named after them", async () => {
    const by = { author_name: ["Sun Tzu"], first_publish_year: 1900 };
    const named = { ...by, key: "/works/OL20W", title: "Sun Tzu", readinglog_count: 3 };
    const war = { ...by, key: "/works/OL21W", title: "The Art of War", readinglog_count: 9000 };
    expect(await titles("sun tzu", { own: [named, war] })).toEqual(["The Art of War", "Sun Tzu"]);
  });

  it("finds a book by its title and author together", async () => {
    expect(await titles("circe miller", { anywhere: [circe] })).toEqual(["Circe"]);
  });

  it("lists the same book once, and leaves out books about it", async () => {
    const copy = { ...circe, key: "/works/OL9W", readinglog_count: 2 };
    const guide = { ...circe, key: "/works/OL10W", title: "Circe: Summary and Analysis" };
    expect(await titles("circe", { own: [copy, guide, circe] })).toEqual(["Circe"]);
  });

  it("puts what most people read first among books that fit equally", async () => {
    const older = {
      ...circe,
      key: "/works/OL11W",
      author_name: ["Anne De Courcy"],
      readinglog_count: 3,
    };
    const found = await openLibrary.search("circe", library({ own: [older, circe] }).get);
    expect(found.map(({ subtitle }) => subtitle)).toEqual([
      "Madeline Miller · 2018",
      "Anne De Courcy · 2018",
    ]);
  });

  it("does without translations when they don't load", async () => {
    const rare = { ...circe, readinglog_count: 4 };
    expect(await titles("circe", { own: [rare], translated: new Error("HTTP 500") })).toEqual([
      "Circe",
    ]);
  });

  it("says so when nothing answers", async () => {
    const get = (async () => {
      throw new Error("HTTP 503");
    }) as GetJson;
    await expect(openLibrary.search("circe", get)).rejects.toThrow("HTTP 503");
  });

  it("asks nothing when there isn't a word in it", async () => {
    const { get, asked } = library({});
    expect(await openLibrary.search("?!", get)).toEqual([]);
    expect(asked).toEqual([]);
  });
});

describe("usualName", () => {
  it("picks the way a name is written most", () => {
    expect(
      usualName(["Homère", "Homer Staff", "Homer", "Homeros", "HOMER", "Homer (ca. 8th cent.)"]),
    ).toBe("Homer");
    expect(
      usualName(["M. Bulgakov", "Bulgakov", "Mikhail Bulgakov", "Mikhail A. Bulgakov", "Mijail"]),
    ).toBe("Mikhail Bulgakov");
  });

  it("puts the names in the order they're mostly put", () => {
    expect(
      usualName(["Dazai Osamu", "Dasai Osamu", "Osamu Dazai", "Osami Dazai", "Osamu Dazaï"]),
    ).toBe("Osamu Dazai");
    expect(usualName(["Higashino Keigo", "Higashino, Keigo", "Keigo Higashino"])).toBe(
      "Keigo Higashino",
    );
    expect(
      usualName(["Tolstoy Leo", "Leo Tolstoi", "Tolstoy, Leo", "LEO TOLSTOY", "Leo Tolstoy"]),
    ).toBe("Leo Tolstoy");
  });

  it("writes them the English way", () => {
    expect(
      usualName(["Fyodor Dostoevski", "Fyodor Dostoevskij", "F. Dostoevskii", "Fyodor Dostoevsky"]),
    ).toBe("Fyodor Dostoevsky");
    expect(usualName(["E. Oda", "Eiichirō Oda", "Oda Eiichirō", "Eiichirō Oda"])).toBe(
      "Eiichiro Oda",
    );
  });

  it("doesn't depend on the order they come in", () => {
    const names = ["Liu Cixin", "Cixin Liu", "Cixin Liu; Liu Cixin"];
    expect(usualName(names)).toBe(usualName(names.toReversed()));
  });
});

describe("reading a book", () => {
  const prince = {
    key: "/works/OL10263W",
    title: "Le petit prince",
    author_name: ["Antoine de Saint-Exupéry"],
    first_publish_year: 1943,
    cover_i: 1,
  };
  const inFrench = "Le Petit Prince est une œuvre de langue française, la plus connue de l'auteur.";
  const reading = (edition: object) =>
    (async (address: string) =>
      address.includes("/search.json")
        ? { docs: [prince] }
        : address.includes("/books/")
          ? edition
          : { description: { value: inFrench } }) as GetJson;

  it("uses the chosen edition's title, cover and facts", async () => {
    const get = reading({
      title: "the little prince",
      covers: [2],
      publishers: ["Harcourt"],
      isbn_10: ["0156012197"],
      number_of_pages: 96,
      languages: [{ key: "/languages/eng" }],
    });
    expect(await openLibrary.read("OL10263W/OL1M", get)).toMatchObject({
      title: "The Little Prince",
      imageUrl: "https://covers.openlibrary.org/b/id/2-L.jpg",
      details: { author: "Antoine de Saint-Exupéry", publisher: "Harcourt", pages: "96" },
      // French says nothing to someone who picked the English book.
      description: null,
    });
  });

  it("keeps a description in the language of the book", async () => {
    expect(await openLibrary.read("OL10263W", reading({}))).toMatchObject({
      title: "Le petit prince",
      description: inFrench,
    });
  });
});
