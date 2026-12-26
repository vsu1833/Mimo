import {
  answers,
  api,
  CAST,
  detail,
  idOf,
  IMDB_ID,
  minutesOf,
  RELEASED,
  values,
  type Claims,
} from "../sources/wikidata";
import type { GetJson } from "../types";
import type { About, Person } from "./types";

const VOICES = "P725";
const PART = "P453";
const PART_NAMED = "P4633";
const LANGUAGE = "P407";
const FIRST_LANGUAGE = "P364";
const SCORE = "P444";
const SCORE_BY = "P447";
const YOUTUBE = "P1651";

/** Where it can be watched or bought: its number there, and the address that makes. */
const SERVICES: [property: string, name: string, address: string][] = [
  ["P1874", "Netflix", "https://www.netflix.com/title/$1"],
  ["P8055", "Prime Video", "https://www.amazon.com/gp/video/detail/$1"],
  ["P11049", "JioHotstar", "https://hotstar.com/$1"],
  ["P7595", "Disney+", "https://www.disneyplus.com/movies/wd/$1"],
  ["P7596", "Disney+", "https://www.disneyplus.com/series/wp/$1"],
  ["P9586", "Apple TV", "https://tv.apple.com/movie/$1"],
  ["P9751", "Apple TV", "https://tv.apple.com/show/$1"],
  ["P8298", "HBO Max", "https://play.hbomax.com/$1"],
  ["P6466", "Hulu", "https://www.hulu.com/movie/$1"],
  ["P6467", "Hulu", "https://www.hulu.com/series/$1"],
  ["P9465", "SonyLIV", "https://www.sonyliv.com/shows/$1"],
  ["P11330", "Crunchyroll", "https://crunchyroll.com/series/$1"],
  ["P7299", "MUBI", "https://mubi.com/films/$1"],
  ["P1733", "Steam", "https://store.steampowered.com/app/$1/"],
  ["P12332", "PlayStation", "https://store.playstation.com/concept/$1"],
  ["P5944", "PlayStation", "https://store.playstation.com/en-us/product/$1"],
  ["P5885", "Xbox", "https://www.microsoft.com/p/-/$1"],
  ["P8084", "Nintendo", "https://www.nintendo.com/us/store/products/$1/"],
  ["P6278", "Epic Games", "https://store.epicgames.com/p/$1"],
  ["P2725", "GOG", "https://www.gog.com/$1"],
  ["P3861", "App Store", "https://apps.apple.com/app/id$1"],
  ["P3418", "Google Play", "https://play.google.com/store/apps/details?id=$1"],
];

/** Whose scores mean something to most people, and how each is written. */
const SCORES: [entity: string, name: string, written: RegExp][] = [
  ["Q37312", "IMDb", /^(\d(?:\.\d)?)\/10$/],
  ["Q105584", "Rotten Tomatoes", /^(\d{1,3}\s?%)$/],
  ["Q150248", "Metacritic", /^(\d{1,3})\/100$/],
];

const PEOPLE_MAX = 16;
const TRAILERS_MAX = 5;
/** As many as Wikidata and Wikipedia answer for at once. */
const AT_ONCE = 50;

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

/** The first day it was shown anywhere; one that only has the year doesn't count. */
export function releasedOn(claims: Claims) {
  const times = values(claims, RELEASED) as { time?: string; precision?: number }[];
  const year = times
    .map(({ time }) => time?.slice(1, 5))
    .filter((one) => one && /^\d{4}$/.test(one))
    .sort()[0];
  const days = times
    .filter(({ precision }) => precision === 11)
    .map(({ time }) => time?.match(/^\+(\d{4}-\d\d-\d\d)T/)?.[1])
    .filter((day): day is string => Boolean(day));
  return days.sort().find((day) => day.startsWith(year ?? "?")) ?? null;
}

export function servicesOf(claims: Claims) {
  const services = new Map<string, string>();
  for (const [property, name, address] of SERVICES) {
    const id = text(values(claims, property)[0]);
    if (id && !services.has(name)) services.set(name, address.replace("$1", encodeURI(id)));
  }
  return [...services].map(([name, url]) => ({ name, url }));
}

export function scoresOf(claims: Claims) {
  const all = answers(claims, SCORE);
  return SCORES.flatMap(([entity, by, written]) => {
    const given = all
      .filter((claim) => idOf(detail(claim, SCORE_BY)) === entity)
      .map((claim) => text(claim.mainsnak?.datavalue?.value)?.match(written)?.[1]);
    const score = given.findLast(Boolean)?.replace(/\s/g, "");
    return score ? [{ by, score }] : [];
  });
}

interface Player {
  id: string;
  /** Who they play: another entry, or just a name. */
  part: { id: string } | string | null;
  voice: boolean;
}

/**
 * Who's in it, in the order it's listed. An animated film has voices, often of
 * several versions; the ones of its first language come first.
 */
export function playersIn(claims: Claims): Player[] {
  const first = values(claims, FIRST_LANGUAGE).map(idOf);
  const listed = (property: string, voice: boolean) =>
    answers(claims, property).flatMap((claim) => {
      const id = idOf(claim.mainsnak?.datavalue?.value);
      const part = idOf(detail(claim, PART));
      const language = idOf(detail(claim, LANGUAGE));
      if (!id) return [];
      return [
        {
          id,
          part: part ? { id: part } : text(detail(claim, PART_NAMED)),
          voice,
          dubbed: Boolean(language && !first.includes(language)),
        },
      ];
    });
  const all = [
    ...listed(CAST, false),
    ...listed(VOICES, true).toSorted((a, b) => Number(a.dubbed) - Number(b.dubbed)),
  ];
  const once = new Set<string>();
  return (
    all
      .filter(({ id }) => !once.has(id) && Boolean(once.add(id)))
      // Whoever's part has an entry or a name plays one that matters.
      .toSorted((a, b) => Number(!a.part) - Number(!b.part))
      .slice(0, PEOPLE_MAX)
      .map(({ id, part, voice }) => ({ id, part, voice }))
  );
}

/** What these are called, and their pages on Wikipedia. */
async function namesOf(ids: string[], get: GetJson) {
  const names = new Map<string, { name: string; page: string | null }>();
  if (!ids.length) return names;
  const data = await api<{
    entities?: Record<
      string,
      { labels?: { en?: { value?: string } }; sitelinks?: { enwiki?: { title?: string } } }
    >;
  }>(get, "www.wikidata.org", {
    action: "wbgetentities",
    ids: ids.slice(0, AT_ONCE).join("|"),
    props: "labels|sitelinks",
    languages: "en",
    languagefallback: "1",
    sitefilter: "enwiki",
  });
  for (const [id, { labels, sitelinks }] of Object.entries(data.entities ?? {})) {
    const name = text(labels?.en?.value);
    if (name) names.set(id, { name, page: sitelinks?.enwiki?.title ?? null });
  }
  return names;
}

/** Free pictures of people, by their pages on Wikipedia. */
async function portraitsOf(pages: string[], get: GetJson) {
  const portraits = new Map<string, string>();
  if (!pages.length) return portraits;
  const data = await api<{
    query?: { pages?: { title: string; thumbnail?: { source?: string } }[] };
  }>(get, "en.wikipedia.org", {
    action: "query",
    titles: pages.slice(0, AT_ONCE).join("|"),
    prop: "pageimages",
    piprop: "thumbnail",
    pithumbsize: "250",
    pilicense: "free",
    pilimit: "50",
  });
  for (const { title, thumbnail } of data.query?.pages ?? []) {
    const url = thumbnail?.source?.split("?")[0];
    if (url && /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url)) portraits.set(title, url);
  }
  return portraits;
}

export const wikipediaPage = (title: string) =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;

export async function peopleIn(claims: Claims, get: GetJson): Promise<Person[]> {
  const players = playersIn(claims);
  const parts = players.flatMap(({ part }) => (part && typeof part === "object" ? [part.id] : []));
  const names = await namesOf([...new Set([...players.map(({ id }) => id), ...parts])], get);
  const pages = players.flatMap(({ id }) => names.get(id)?.page ?? []);
  const portraits = await portraitsOf(pages, get);
  return players.flatMap(({ id, part, voice }) => {
    const who = names.get(id);
    if (!who) return [];
    const plays =
      typeof part === "string" ? part : part ? (names.get(part.id)?.name ?? null) : null;
    return [
      {
        name: who.name,
        role: plays ? `${plays}${voice ? " (voice)" : ""}` : voice ? "Voice" : null,
        photo: (who.page && portraits.get(who.page)) || null,
        url: who.page && wikipediaPage(who.page),
      },
    ];
  });
}

const EXTRA = /\b(trailers?|teasers?|clips?|featurettes?|promo|making of|behind the scenes)\b/i;

/**
 * What a video is called without what it's a video of: "Spirited Away -
 * Official Trailer" → "Official Trailer".
 */
export function trailerName(title: string, work: string) {
  const plain = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const parts = title
    .replace(/[([](19|20)\d\d[)\]]/g, " ")
    .split(/\s+[-–—|:•]\s+|\s*[|•]\s*|:\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const telling = parts.find((part) => EXTRA.test(part)) ?? parts[0] ?? title;
  // "Inception Official Trailer #1" says its name first.
  const words = telling.split(/\s+/);
  const lead = words.findIndex((_, at) => plain(words.slice(0, at + 1).join("")) === plain(work));
  const rest = lead >= 0 ? words.slice(lead + 1).join(" ") : telling;
  // What's left over at its ends, but not the brackets around a word of its own.
  const name = rest.replace(/^[\s\-–—:|"'“”)\]]+|[\s\-–—:|"'“”([]+$/g, "");
  return name || "Trailer";
}

/** Its videos on YouTube that are still there. */
export async function trailersOf(claims: Claims, title: string, get: GetJson) {
  const ids = values(claims, YOUTUBE)
    .map(text)
    .filter((id): id is string => Boolean(id && /^[\w-]{11}$/.test(id)))
    .slice(0, TRAILERS_MAX);
  const found = await Promise.all(
    ids.map(async (id) => {
      const watch = `https://www.youtube.com/watch?v=${id}`;
      const video = await get<{ title?: string }>(
        `https://www.youtube.com/oembed?${new URLSearchParams({ format: "json", url: watch })}`,
      ).catch(() => null);
      return video?.title ? { id, name: trailerName(video.title, title) } : null;
    }),
  );
  return found.filter((one) => one !== null);
}

/** What Wikidata says about it, but for its people and videos, which take more questions. */
export function factsOf(
  claims: Claims,
): Pick<About, "released" | "minutes" | "scores" | "services" | "links"> {
  const imdb = text(values(claims, IMDB_ID)[0]);
  return {
    released: releasedOn(claims),
    minutes: minutesOf(claims),
    scores: scoresOf(claims),
    services: servicesOf(claims),
    links:
      imdb && /^tt\d+$/.test(imdb)
        ? [{ name: "IMDb", url: `https://www.imdb.com/title/${imdb}/` }]
        : [],
  };
}
