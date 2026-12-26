import { describe, expect, it } from "vitest";
import type { GetJson } from "../types";
import { cookbook, wikipedia } from "./wiki";

/** Wikipedia, answering with these pages in this order. */
const answering =
  (...pages: [title: string, description?: string][]) =>
  async (): Promise<unknown> => ({
    query: {
      pages: pages.map(([title, description], at) => ({
        pageid: at + 1,
        index: at + 1,
        title,
        description,
      })),
    },
  });

describe("films and games on Wikipedia", () => {
  it("lists what has exactly that name first, and tells namesakes apart", async () => {
    const get = answering(
      ["God of War Laufey", "Upcoming 2027 video game"],
      ["God of War (2018 video game)", "Action-adventure game"],
      ["God of War Ragnarök", "2022 video game"],
      ["God of War (2005 video game)", "Action-adventure game"],
      ["God of War (franchise)", "Video game series"],
      ["Dwarf Fortress", "2006 management simulation game"],
    ) as GetJson;
    const found = await wikipedia("game").search("god of war", get);
    expect(found.map(({ title, subtitle }) => `${title}: ${subtitle}`)).toEqual([
      "God of War: 2018 · Action-adventure game",
      "God of War: 2005 · Action-adventure game",
      "God of War Laufey: Upcoming 2027 video game",
      "God of War Ragnarök: 2022 video game",
    ]);
  });

  it("knows a film by its note when it has no description", async () => {
    const get = answering(["Gravity (2013 film)"]) as GetJson;
    const [gravity] = await wikipedia("movie").search("gravity", get);
    expect(gravity).toMatchObject({ title: "Gravity", subtitle: "2013 film" });
  });
});

describe("recipes in the Cookbook", () => {
  /** What it's asked for, and what it has for that. */
  const cookbookWith = (has: (terms: string) => string[]) => {
    const asked: string[] = [];
    const get = (async (url: string) => {
      const terms = new URL(url).searchParams.get("gsrsearch")!.replace(/ hastemplate:.*$/, "");
      asked.push(terms);
      return answering(...has(terms).map((name): [string] => [`Cookbook:${name}`]))();
    }) as GetJson;
    return { asked, get };
  };

  it("finds a dish whose name was misspelt, and asks no further", async () => {
    const { asked, get } = cookbookWith((terms) =>
      terms.includes("~") ? ["Masala Dosa", "Masa (Hausa Rice Pancake)"] : [],
    );
    const found = await cookbook.search("masla dosa", get);
    expect(found.map(({ title }) => title)).toEqual(["Masala Dosa"]);
    expect(asked).toEqual(["intitle:masla intitle:dosa*", "intitle:masla~ intitle:dosa~"]);
  });

  it("asks once for a name it knows, and goes by ingredients when it's no name", async () => {
    const known = cookbookWith(() => ["Pancakes (Vegan)"]);
    await cookbook.search("pancakes", known.get);
    expect(known.asked).toEqual(["intitle:pancakes*"]);

    const { get } = cookbookWith((terms) => (terms.includes("intitle") ? [] : ["Chana Saag"]));
    expect(await cookbook.search("chickpeas spinach", get)).toMatchObject([
      { title: "Chana Saag" },
    ]);
  });
});
