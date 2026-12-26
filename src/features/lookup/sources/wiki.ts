import { bestMatches, words } from "@/lib/text-match";
import {
  between,
  genreLabel,
  isWork,
  noteOf,
  platformLabel,
  plain,
  readCookbookPage,
  runtimeLabel,
  shorten,
  withoutNote,
} from "../parse";
import type { FoundItem, GetJson, LookupSource } from "../types";
import {
  api,
  CAST,
  DEVELOPER,
  DIRECTOR,
  GENRE,
  linked,
  minutesOf,
  PLATFORM,
  readEntity,
  RELEASED,
  TVMAZE_ID,
  values,
  type Claims,
} from "./wikidata";

/**
 * Wikipedia finds films and games and describes them; Wikidata has the facts
 * (who directed it, its platforms). Recipes come from Wikibooks' Cookbook.
 * All three are free, with no account.
 */

interface Page {
  pageid: number;
  title: string;
  index?: number;
  missing?: boolean;
  description?: string;
  /** Of its text, in bytes. */
  length?: number;
  extract?: string;
  fullurl?: string;
  thumbnail?: { source: string };
  pageprops?: { wikibase_item?: string };
}
interface Pages {
  query?: { pages?: Page[] };
}

/** Pictures only from Wikimedia's own servers, without tracking parameters. */
function picture(page: Page) {
  const url = page.thumbnail?.source.split("?")[0];
  return url && /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url) ? url : null;
}

const inOrder = (data: Pages) =>
  (data.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));

// ----- Finding pages by the title typed so far --------------------------------

/** Fewer letters than this begin too many words to be looked up. */
const MIN_UNFINISHED = 3;

/**
 * Asks for titles with every typed word, the last of which may be unfinished:
 * "3 idi" → intitle:3 intitle:idi*. A last word of a letter or two is left for
 * ranking what's found.
 */
export function titleSearch(typed: string) {
  const all = words(typed);
  const unfinished = (all.at(-1) ?? "").length >= MIN_UNFINISHED;
  const asked = unfinished || all.length < 2 ? all : all.slice(0, -1);
  return asked
    .map((word, at) => `intitle:${word}${unfinished && at === asked.length - 1 ? "*" : ""}`)
    .join(" ");
}

/** Asks for titles with every typed word, give or take a letter or two in the longer ones. */
const nearTitleSearch = (typed: string) =>
  words(typed)
    .map((word) => `intitle:${word}${word.length > MIN_UNFINISHED ? "~" : ""}`)
    .join(" ");

const LIST = {
  action: "query",
  prop: "description|pageimages|info",
  piprop: "thumbnail",
  pithumbsize: "250",
  pilicense: "any",
  pilimit: "20",
};

/** Pages that carry a template, by the title typed so far, best known first. */
const withTemplate = (get: GetJson, typed: string, template: string, more = {}) =>
  api<Pages>(get, "en.wikipedia.org", {
    ...LIST,
    ...more,
    generator: "search",
    gsrsearch: `${titleSearch(typed)} hastemplate:"${template}"`,
    gsrqiprofile: "popular_inclinks_pv",
    gsrlimit: "20",
  }).then(inOrder);

/** Pages whose titles begin with what's typed, give or take a letter. */
const beginningWith = (get: GetJson, typed: string, more = {}) =>
  api<Pages>(get, "en.wikipedia.org", {
    ...LIST,
    ...more,
    generator: "prefixsearch",
    gpssearch: typed,
    gpsprofile: "fuzzy",
    gpslimit: "20",
    redirects: "1",
  }).then(inOrder);

/** Well-known TV shows by name, for a source that only finds whole words. */
export async function showNames(typed: string, get: GetJson) {
  const props = { prop: "description|pageprops", ppprop: "wikibase_item" };
  const [listed, begun] = await Promise.all([
    withTemplate(get, typed, "Infobox television", props),
    beginningWith(get, typed, props).catch(() => []),
  ]);
  // Anime has facts of another kind, but its pages say they're on television.
  const shown = begun.filter(
    ({ title, description }) =>
      /\b(television|tv) (mini-?)?series\b/i.test(`${noteOf(title)} ${description ?? ""}`) &&
      !/^(list of|season \d+ of)\b|\bseason \d+$/i.test(withoutNote(title)),
  );
  // The best of either kind first; both kinds may have the same one.
  const pages = Array.from({ length: Math.max(listed.length, shown.length) }, (_, at) => [
    shown[at],
    listed[at],
  ]).flat();
  const names = new Map<string, { name: string; entity: string | null }>();
  for (const page of pages) {
    const name = page && withoutNote(page.title);
    if (name && !names.has(name)) {
      names.set(name, { name, entity: page.pageprops?.wikibase_item ?? null });
    }
  }
  return bestMatches(typed, [...names.values()], ({ name }) => ({ title: name }));
}

// ----- Facts from Wikidata ----------------------------------------------------

/** A show's number at TVmaze, whatever it's called there. */
export async function tvmazeId(entity: string, get: GetJson) {
  const { claims = {} } = await api<{ claims?: Claims }>(get, "www.wikidata.org", {
    action: "wbgetclaims",
    entity,
    property: TVMAZE_ID,
  });
  const id = values(claims, TVMAZE_ID)[0];
  return typeof id === "string" && /^\d{1,12}$/.test(id) ? id : null;
}

async function facts(type: "movie" | "game", entity: string, get: GetJson) {
  const claims = (await readEntity({ id: entity }, get))?.claims ?? {};
  const wanted: Record<string, string[]> =
    type === "movie"
      ? {
          director: linked(claims, DIRECTOR, 3),
          cast: linked(claims, CAST, 6),
          genre: linked(claims, GENRE, 6),
        }
      : {
          platform: linked(claims, PLATFORM, 10),
          developer: linked(claims, DEVELOPER, 3),
          genre: linked(claims, GENRE, 6),
        };
  const ids = [...new Set(Object.values(wanted).flat())];
  const names = ids.length
    ? await api<{ entities?: Record<string, { labels?: { en?: { value: string } } }> }>(
        get,
        "www.wikidata.org",
        {
          action: "wbgetentities",
          ids: ids.join("|"),
          props: "labels",
          languages: "en",
          languagefallback: "1",
        },
      )
    : {};
  const details: Record<string, string> = {};
  for (const [key, of] of Object.entries(wanted)) {
    const labels = of
      .map((id) => names.entities?.[id]?.labels?.en?.value ?? "")
      .map((name) =>
        key === "genre" ? genreLabel(name) : key === "platform" ? platformLabel(name) : name,
      )
      .filter(Boolean);
    if (labels.length) {
      details[key] = [...new Set(labels)].slice(0, key === "genre" ? 3 : undefined).join(", ");
    }
  }
  const years = values(claims, RELEASED)
    .map((value) => (value as { time?: string }).time?.match(/^\+(\d{4})/)?.[1])
    .filter((year): year is string => Boolean(year));
  if (years.length) details.year = years.sort()[0];
  const runtime = type === "movie" && runtimeLabel(minutesOf(claims));
  if (runtime) details.runtime = runtime;
  return details;
}

// ----- Films and games --------------------------------------------------------

const YEAR = /\b(19|20)\d\d\b/;

/** What a page is in a few words, with the year if only its title has that. */
function inShort({ title, description }: Page) {
  const note = noteOf(title);
  if (!description) return note || null;
  const year = YEAR.exec(note)?.[0];
  return year && !YEAR.test(description) ? `${year} · ${description}` : description;
}

const MAX_FOUND = 8;

export function wikipedia(type: "movie" | "game"): LookupSource {
  const template = type === "movie" ? "Infobox film" : "Infobox video game";
  /** The film or game itself, not its soundtrack or its series. */
  const works = (pages: Page[], listed: boolean) =>
    pages
      .filter((page) => isWork(type, page, listed))
      .map((page): FoundItem => ({
        ref: String(page.pageid),
        title: withoutNote(page.title),
        subtitle: inShort(page),
        imageUrl: picture(page),
        // The more people care about something, the longer its article.
        known: between(page.length ?? 0, 5_000, 100_000),
      }));
  const closest = (typed: string, found: FoundItem[]) =>
    bestMatches(typed, found, ({ title }) => ({ title })).slice(0, MAX_FOUND);

  return {
    async search(query, get) {
      const found = closest(query, works(await withTemplate(get, query, template), true));
      if (found.length) return found;
      // Misspelled, or written differently: "incepton", "3idiots", "ocean's".
      const nearly = works(await beginningWith(get, query), false);
      if (nearly.length || words(query).length < 2) return nearly.slice(0, MAX_FOUND);
      // Not by its title at all: "tom hanks island".
      const about = await api<Pages>(get, "en.wikipedia.org", {
        ...LIST,
        generator: "search",
        gsrsearch: `${words(query).join(" ")} hastemplate:"${template}"`,
        gsrlimit: "10",
      });
      return works(inOrder(about), true).slice(0, MAX_FOUND);
    },

    async read(ref, get) {
      const data = await api<Pages>(get, "en.wikipedia.org", {
        action: "query",
        pageids: ref,
        prop: "extracts|pageimages|pageprops|info|description",
        exintro: "1",
        explaintext: "1",
        inprop: "url",
        ppprop: "wikibase_item",
        piprop: "thumbnail",
        pithumbsize: "960",
        pilicense: "any",
      });
      const page = data.query?.pages?.[0];
      if (!page || page.missing || !page.fullurl) return null;
      const entity = page.pageprops?.wikibase_item;
      const details = entity ? await facts(type, entity, get).catch(() => ({})) : {};
      return {
        title: withoutNote(page.title),
        description: shorten((page.extract ?? "").split("\n")[0].trim(), 800) || null,
        details,
        imageUrl: picture(page),
        url: page.fullurl,
        source: "Wikipedia",
      };
    },
  };
}

// ----- Recipes ----------------------------------------------------------------

const recipeTitle = (title: string) =>
  title
    .replace(/^Cookbook:/, "")
    // Several versions of one dish are numbered.
    .replace(/\s+[IVX]+$/, "");

export const cookbook: LookupSource = {
  async search(query, get) {
    const find = async (terms: string) => {
      const data = await api<Pages>(get, "en.wikibooks.org", {
        action: "query",
        generator: "search",
        gsrsearch: `${terms} hastemplate:"recipe summary"`,
        gsrnamespace: "102",
        gsrlimit: "20",
        prop: "pageimages|extracts",
        piprop: "thumbnail",
        pithumbsize: "250",
        pilimit: "20",
        exintro: "1",
        explaintext: "1",
        exsentences: "1",
        exlimit: "20",
      });
      return inOrder(data).map((page): FoundItem => {
        const about = plain(page.extract?.split("\n").find((line) => !line.includes("|")));
        return {
          ref: String(page.pageid),
          title: recipeTitle(page.title),
          subtitle: about ? shorten(about, 140) : null,
          imageUrl: picture(page),
          // Nothing says which are well known. A dish is likelier meant than
          // an obscure film of that name.
          known: 0.6,
        };
      });
    };
    // By its name, then by its name spelled a little differently: "masla dosa".
    for (const terms of [titleSearch(query), nearTitleSearch(query)]) {
      const named = bestMatches(query, await find(terms), ({ title }) => ({ title }));
      if (named.length) return named.slice(0, MAX_FOUND);
    }
    // By what's in it: "chickpeas spinach".
    return (await find(words(query).join(" "))).slice(0, MAX_FOUND);
  },

  async read(ref, get) {
    // By its number, or by its name in an address ("Cookbook:Pancakes").
    const numbered = /^\d+$/.test(ref);
    const [about, content] = await Promise.all([
      api<Pages>(get, "en.wikibooks.org", {
        action: "query",
        ...(numbered ? { pageids: ref } : { titles: ref }),
        prop: "pageimages|info",
        inprop: "url",
        piprop: "thumbnail",
        pithumbsize: "960",
      }),
      api<{ parse?: { text?: string } }>(get, "en.wikibooks.org", {
        action: "parse",
        ...(numbered ? { pageid: ref } : { page: ref }),
        prop: "text",
      }),
    ]);
    const page = about.query?.pages?.[0];
    if (!page?.fullurl || !page.title.startsWith("Cookbook:") || !content.parse?.text) return null;
    const recipe = readCookbookPage(content.parse.text);
    const details: Record<string, string | string[]> = {};
    if (recipe.servings) details.servings = recipe.servings;
    if (recipe.totalTime) details.total_time = recipe.totalTime;
    if (recipe.cuisine) details.cuisine = recipe.cuisine;
    if (recipe.ingredients.length) details.ingredients = recipe.ingredients;
    if (recipe.instructions.length) details.instructions = recipe.instructions;
    return {
      title: recipeTitle(page.title),
      description: recipe.description && shorten(recipe.description, 800),
      details,
      imageUrl: picture(page),
      url: page.fullurl,
      source: "Wikibooks",
    };
  },
};
