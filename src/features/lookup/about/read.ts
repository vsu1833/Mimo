import "server-only";
import type { MediaType } from "@/features/library/tracker-schema";
import { atMost, getJson, HOUR, remember } from "@/lib/server/open-data";
import { findNamedWork } from "../named";
import { entityWith, IMDB_ID, readEntity, type Entity } from "../sources/wikidata";
import type { GetJson } from "../types";
import { aboutKey, readAddress, type Address, type Work } from "./address";
import { NOTHING_KNOWN, type About, type Person } from "./types";
import { factsOf, peopleIn, trailersOf } from "./wikidata";

/** Wikidata turns away whoever asks for too much at once. */
const politely = atMost(2);
const WIKIDATA = { name: "Wikidata", url: "https://www.wikidata.org" };
const WIKIPEDIA = { name: "Wikipedia", url: "https://en.wikipedia.org" };

const entityBehind = async (address: Address | null, get: GetJson): Promise<Entity | null> => {
  if (!address) return null;
  if ("page" in address) return readEntity(address, get);
  if (!("property" in address)) return null;
  const id = await entityWith(address.property, address.value, get);
  return id ? readEntity({ id }, get) : null;
};

/** A film or a game, all of it by way of Wikidata. */
async function aboutEntity({ id, claims }: Entity, title: string, get: GetJson): Promise<About> {
  const [people, trailers] = await Promise.all([
    peopleIn(claims, get),
    trailersOf(claims, title, get),
  ]);
  return {
    ...NOTHING_KNOWN,
    ...factsOf(claims),
    people,
    trailers,
    sources: [
      { ...WIKIDATA, url: `${WIKIDATA.url}/wiki/${id}` },
      ...(people.some(({ photo }) => photo) ? [WIKIPEDIA] : []),
    ],
  };
}

interface Show {
  url: string;
  premiered: string | null;
  averageRuntime: number | null;
  rating?: { average: number | null };
  network: { name: string } | null;
  webChannel: { name: string } | null;
  externals?: { imdb: string | null };
  _embedded?: {
    cast?: {
      person: { name: string; url: string; image: { medium?: string } | null };
      character: { name: string } | null;
      voice?: boolean;
      self?: boolean;
    }[];
    images?: {
      type: string | null;
      resolutions?: { original?: { url: string; width: number; height: number } };
    }[];
  };
}

const PEOPLE_MAX = 16;
const fromTvmaze = (url: string | undefined) =>
  url?.startsWith("https://static.tvmaze.com/") ? url : null;

/** A show: its cast from TVmaze; its trailers, and where to watch it, from Wikidata. */
async function aboutShow(id: string, title: string, get: GetJson): Promise<About> {
  const show = await get<Show>(`https://api.tvmaze.com/shows/${id}?embed[]=cast&embed[]=images`);
  const { cast = [], images = [] } = show._embedded ?? {};
  const imdb = show.externals?.imdb;
  // Without its trailers it's still a page worth having.
  const entity = imdb
    ? await entityBehind({ property: IMDB_ID, value: imdb }, get).catch(() => null)
    : null;
  const facts = entity ? factsOf(entity.claims) : null;
  const people = new Map<string, Person>();
  for (const { person, character, voice, self } of cast) {
    if (people.has(person.name)) continue;
    const part = self ? null : character?.name;
    people.set(person.name, {
      name: person.name,
      role: part ? `${part}${voice ? " (voice)" : ""}` : self ? "Themselves" : null,
      photo: fromTvmaze(person.image?.medium),
      url: person.url,
    });
  }
  const scene = images.find(({ type }) => type === "background")?.resolutions?.original;
  return {
    ...NOTHING_KNOWN,
    released: show.premiered,
    minutes: show.averageRuntime,
    network: show.network?.name ?? show.webChannel?.name ?? null,
    scores: facts?.scores.length
      ? facts.scores
      : show.rating?.average
        ? [{ by: "TVmaze", score: String(show.rating.average) }]
        : [],
    services: facts?.services ?? [],
    trailers: entity ? await trailersOf(entity.claims, title, get) : [],
    people: [...people.values()].slice(0, PEOPLE_MAX),
    scene: scene && fromTvmaze(scene.url) ? scene : null,
    links: facts?.links ?? [],
    sources: [{ name: "TVmaze", url: show.url }, ...(entity ? [WIKIDATA] : [])],
  };
}

const LIBRARY = "https://openlibrary.org";
const AUTHORS_MAX = 3;

/** A book: who wrote it, and what its readers give it. */
async function aboutBook(id: string, get: GetJson): Promise<About> {
  const [work, ratings] = await Promise.all([
    get<{ authors?: { author?: { key?: string } }[] }>(`${LIBRARY}/works/${id}.json`),
    get<{ summary?: { average?: number | null; count?: number } }>(
      `${LIBRARY}/works/${id}/ratings.json`,
    ).catch(() => null),
  ]);
  const keys = (work.authors ?? [])
    .map(({ author }) => author?.key)
    .filter((key): key is string => /^\/authors\/OL\d+A$/.test(key ?? ""))
    .slice(0, AUTHORS_MAX);
  const authors = await Promise.all(
    keys.map((key) =>
      get<{ name?: string; photos?: number[] }>(`${LIBRARY}${key}.json`).catch(() => null),
    ),
  );
  const { average, count = 0 } = ratings?.summary ?? {};
  return {
    ...NOTHING_KNOWN,
    // A handful of readers says little about a book.
    scores:
      average && count >= 10 ? [{ by: "Open Library", score: `${average.toFixed(1)}/5` }] : [],
    people: authors.flatMap((author, at) => {
      if (!author?.name) return [];
      const photo = author.photos?.find((number) => number > 0);
      return [
        {
          name: author.name,
          role: "Author",
          photo: photo ? `https://covers.openlibrary.org/a/id/${photo}-M.jpg` : null,
          url: `${LIBRARY}${keys[at]}`,
        },
      ];
    }),
    sources: [{ name: "Open Library", url: `${LIBRARY}/works/${id}` }],
  };
}

const wanted: Record<MediaType, (address: Address) => boolean> = {
  movie: (address) => "page" in address || "property" in address,
  game: (address) => "page" in address || "property" in address,
  tv_show: (address) => "show" in address,
  book: (address) => "book" in address,
};

async function look(work: Work, get: GetJson): Promise<About> {
  const { type, title, details } = work;
  let address = readAddress(work.url);
  if (!address || !wanted[type](address)) {
    // Saved from somewhere else, like a review or a video about it.
    const found = await findNamedWork(type, title, details);
    address = readAddress(found?.url ?? null);
  }
  if (!address) return NOTHING_KNOWN;
  if ("show" in address) return aboutShow(address.show, title, get);
  if ("book" in address) return aboutBook(address.book, get);
  const entity = await entityBehind(address, get);
  return entity ? aboutEntity(entity, title, get) : NOTHING_KNOWN;
}

const known = remember<About>("about-works", 300, 12 * HOUR);

/**
 * What's publicly known about it. It takes a few questions, so nobody should
 * wait for it; asked once, it's remembered, unless it's to be read `again`.
 * Throws when a source fails.
 */
export function readAbout(work: Work, again = false): Promise<About> {
  const read = () => politely(() => look(work, getJson));
  return again ? read() : known(aboutKey(work), read);
}
