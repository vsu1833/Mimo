import { describe, expect, it } from "vitest";
import type { Claim, Claims } from "../sources/wikidata";
import type { GetJson } from "../types";
import {
  factsOf,
  peopleIn,
  playersIn,
  releasedOn,
  scoresOf,
  servicesOf,
  trailerName,
  trailersOf,
} from "./wikidata";

/** An answer, and what's said about it. */
const say = (value: unknown, about: Record<string, unknown> = {}, rank = "normal"): Claim => ({
  rank,
  mainsnak: { datavalue: { value } },
  qualifiers: Object.fromEntries(
    Object.entries(about).map(([property, detail]) => [
      property,
      [{ datavalue: { value: detail } }],
    ]),
  ),
});
const day = (date: string, precision = 11) => say({ time: `+${date}T00:00:00Z`, precision });

describe("when a film came out", () => {
  it("is the first day it was shown anywhere", () => {
    const claims = { P577: [day("2002-09-20"), day("2001-07-20"), day("2001-07-27")] };
    expect(releasedOn(claims)).toBe("2001-07-20");
  });

  it("isn't a later day when the first year has none", () => {
    expect(releasedOn({ P577: [day("2001-00-00", 9), day("2002-09-20")] })).toBeNull();
    expect(releasedOn({})).toBeNull();
  });
});

describe("where it can be watched or bought", () => {
  it("leads to its page there, once for each service", () => {
    const claims = {
      P1874: [say("60023642")],
      P9586: [say("umc.cmc.1")],
      P9751: [say("umc.cmc.2")],
      P2725: [say("game/outer wilds")],
    };
    expect(servicesOf(claims)).toEqual([
      { name: "Netflix", url: "https://www.netflix.com/title/60023642" },
      { name: "Apple TV", url: "https://tv.apple.com/movie/umc.cmc.1" },
      { name: "GOG", url: "https://www.gog.com/game/outer%20wilds" },
    ]);
  });

  it("leaves out what turned out wrong", () => {
    expect(servicesOf({ P1874: [say("1", {}, "deprecated")] })).toEqual([]);
  });
});

describe("what it's given elsewhere", () => {
  const score = (value: string, by: string) => say(value, { P447: { id: by } });

  it("is the last one of those most people know", () => {
    const claims = {
      P444: [
        score("96%", "Q105584"),
        // The average of its critics, which isn't the number they show.
        score("8.6/10", "Q105584"),
        score("8.5/10", "Q37312"),
        score("8.6/10", "Q37312"),
        score("96/100", "Q150248"),
        score("5/5", "Q999"),
      ],
    };
    expect(scoresOf(claims)).toEqual([
      { by: "IMDb", score: "8.6" },
      { by: "Rotten Tomatoes", score: "96%" },
      { by: "Metacritic", score: "96" },
    ]);
  });
});

describe("who's in it", () => {
  const claims: Claims = {
    P364: [say({ id: "Q-japanese" })],
    P161: [say({ id: "Q-extra" }), say({ id: "Q-lead" }, { P453: { id: "Q-part" } })],
    P725: [
      say({ id: "Q-dub" }, { P4633: "Chihiro", P407: { id: "Q-english" } }),
      say({ id: "Q-voice" }, { P4633: "Chihiro", P407: { id: "Q-japanese" } }),
      say({ id: "Q-lead" }),
    ],
  };

  it("starts with those who play someone, and with the voices of its own language", () => {
    expect(playersIn(claims)).toEqual([
      { id: "Q-lead", part: { id: "Q-part" }, voice: false },
      { id: "Q-voice", part: "Chihiro", voice: true },
      { id: "Q-dub", part: "Chihiro", voice: true },
      { id: "Q-extra", part: null, voice: false },
    ]);
  });

  it("gives them their names, parts and free pictures in two questions", async () => {
    const asked: string[] = [];
    const named = (value: string, page?: string) => ({
      labels: { en: { value } },
      sitelinks: page ? { enwiki: { title: page } } : {},
    });
    const get = (async (url: string) => {
      const { hostname } = new URL(url);
      asked.push(hostname);
      return hostname === "www.wikidata.org"
        ? {
            entities: {
              "Q-lead": named("Ana Alves", "Ana Alves (actress)"),
              "Q-part": named("The Baker"),
              "Q-voice": named("Rumi Hiiragi", "Rumi Hiiragi"),
              "Q-dub": named("Daveigh Chase"),
            },
          }
        : {
            query: {
              pages: [
                {
                  title: "Ana Alves (actress)",
                  thumbnail: { source: "https://upload.wikimedia.org/ana.jpg?width=250" },
                },
                { title: "Rumi Hiiragi", thumbnail: { source: "https://example.org/rumi.jpg" } },
              ],
            },
          };
    }) as GetJson;
    expect(await peopleIn(claims, get)).toEqual([
      {
        name: "Ana Alves",
        role: "The Baker",
        photo: "https://upload.wikimedia.org/ana.jpg",
        url: "https://en.wikipedia.org/wiki/Ana_Alves_(actress)",
      },
      {
        name: "Rumi Hiiragi",
        role: "Chihiro (voice)",
        photo: null,
        url: "https://en.wikipedia.org/wiki/Rumi_Hiiragi",
      },
      { name: "Daveigh Chase", role: "Chihiro (voice)", photo: null, url: null },
    ]);
    expect(asked).toEqual(["www.wikidata.org", "en.wikipedia.org"]);
  });
});

describe("its trailers", () => {
  it.each([
    ["Spirited Away - Official Trailer", "Spirited Away", "Official Trailer"],
    [
      "Inception (2010) Official Trailer #1 - Christopher Nolan Movie HD",
      "Inception",
      "Official Trailer #1",
    ],
    ["Amélie | Trailer (HD)", "Amélie", "Trailer (HD)"],
    ["Parasite", "Parasite", "Trailer"],
    ["Bande-annonce", "Amélie", "Bande-annonce"],
  ])("%s", (title, work, name) => {
    expect(trailerName(title, work)).toBe(name);
  });

  it("are the videos that are still there", async () => {
    const get = (async (url: string) => {
      if (decodeURIComponent(url).endsWith("v=gone_video_")) throw new Error("400");
      return { title: "Dark | Teaser" };
    }) as GetJson;
    const claims = { P1651: [say("gone_video_"), say("ByXuk9QqQkk"), say("not an id")] };
    expect(await trailersOf(claims, "Dark", get)).toEqual([{ id: "ByXuk9QqQkk", name: "Teaser" }]);
  });
});

describe("the rest of what's said about it", () => {
  it("is its length and its page on IMDb", () => {
    const claims = {
      P2047: [say({ amount: "+125", unit: "http://www.wikidata.org/entity/Q7727" })],
      P345: [say("tt0245429")],
    };
    expect(factsOf(claims)).toMatchObject({
      minutes: 125,
      links: [{ name: "IMDb", url: "https://www.imdb.com/title/tt0245429/" }],
    });
    expect(factsOf({ P345: [say("nm0594503")] }).links).toEqual([]);
  });
});
