import { describe, expect, it } from "vitest";
import type { GetJson } from "../types";
import { tvmaze } from "./tvmaze";

const show = (id: number, name: string, premiered: string, weight = 60) => ({
  id,
  name,
  premiered,
  weight,
  url: `https://www.tvmaze.com/shows/${id}`,
  summary: null,
  image: null,
  network: null,
  webChannel: { name: "Netflix" },
});

const paper = show(27436, "La Casa de Papel", "2017-05-02");
const korea = show(57932, "Money Heist: Korea - Joint Economic Area", "2022-06-24");

describe("TV shows", () => {
  it("finds a show by the name it has in English", async () => {
    const get = (async (address: string) => {
      const { host, pathname } = new URL(address);
      if (pathname === "/search/shows") return [{ show: korea }, { show: paper }];
      if (pathname === "/shows/27436") return paper;
      if (pathname === "/singlesearch/shows") return korea;
      if (host === "en.wikipedia.org") {
        return {
          query: {
            pages: [{ pageid: 1, title: "Money Heist", pageprops: { wikibase_item: "Q30608646" } }],
          },
        };
      }
      const claim = { mainsnak: { datavalue: { value: "27436" } } };
      return { claims: { P8600: [claim] } };
    }) as GetJson;
    const found = await tvmaze.search("money heist", get);
    expect(found.map(({ title, subtitle }) => [title, subtitle])).toEqual([
      ["Money Heist", "La Casa de Papel · 2017 · Netflix"],
      ["Money Heist: Korea - Joint Economic Area", "2022 · Netflix"],
    ]);
  });

  it("puts what's most popular first where several fit", async () => {
    const girl = show(1, "The Crow Girl", "2025-01-16", 84);
    const crown = show(2, "The Crown", "2016-11-04", 99);
    const get = (async (address: string) =>
      new URL(address).pathname === "/search/shows"
        ? [{ show: girl }, { show: crown }]
        : {}) as GetJson;
    const found = await tvmaze.search("the crow", get);
    expect(found.map(({ title }) => title)).toEqual(["The Crown", "The Crow Girl"]);
  });

  it("answers at once when a well-known show has exactly that name", async () => {
    const crown = show(2, "The Crown", "2016-11-04", 99);
    const get = (async (address: string) => {
      if (new URL(address).pathname === "/search/shows") return [{ show: crown }];
      return new Promise(() => {}); // Wikipedia never answers.
    }) as GetJson;
    expect((await tvmaze.search("the crown", get))[0]).toMatchObject({ ref: "2", known: 0.98 });
  });

  it("completes the name of an anime, which TVmaze shortens", async () => {
    const slayer = {
      ...show(41469, "Demon Slayer", "2019-04-06"),
      webChannel: { name: "Fuji TV" },
    };
    const page = (title: string, description: string, wikibase_item: string, index: number) => ({
      pageid: index,
      index,
      title,
      description,
      pageprops: { wikibase_item },
    });
    const get = (async (address: string) => {
      const { host, pathname, searchParams } = new URL(address);
      if (pathname === "/search/shows") return [];
      if (pathname === "/shows/41469") return slayer;
      if (pathname === "/singlesearch/shows") throw new Error("404");
      if (host === "en.wikipedia.org") {
        const begun = searchParams.get("generator") === "prefixsearch";
        const name = "Demon Slayer: Kimetsu no Yaiba";
        const pages = [
          page(name, "Japanese manga series by Koyoharu Gotouge", "Q1", 1),
          page(`${name} season 2`, "Second season of the television series", "Q2", 2),
          page(`${name} (TV series)`, "Japanese anime television series", "Q3", 3),
        ];
        return { query: { pages: begun ? pages : [] } };
      }
      const claim = { mainsnak: { datavalue: { value: "41469" } } };
      return searchParams.get("entity") === "Q3" ? { claims: { P8600: [claim] } } : {};
    }) as GetJson;
    const found = await tvmaze.search("demon sl", get);
    expect(found.map(({ ref, title }) => [ref, title])).toEqual([["41469", "Demon Slayer"]]);
  });
});
