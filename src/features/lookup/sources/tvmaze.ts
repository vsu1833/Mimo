import { bestMatches, typedMatch, words } from "@/lib/text-match";
import { plain, shorten } from "../parse";
import type { FoundItem, GetJson, LookupSource } from "../types";
import { showNames, tvmazeId } from "./wiki";

/** TV shows, from TVmaze (https://www.tvmaze.com/api): free, no account. */
const API = "https://api.tvmaze.com";

interface Show {
  id: number;
  url: string;
  name: string;
  premiered: string | null;
  genres?: string[];
  summary: string | null;
  /** How popular it is among TVmaze's shows, up to 100. */
  weight?: number;
  image: { medium?: string; original?: string } | null;
  network: { name: string } | null;
  webChannel: { name: string } | null;
  _embedded?: {
    cast?: { person: { name: string } }[];
    crew?: { type: string; person: { name: string } }[];
    seasons?: { number: number; premiereDate: string | null }[];
  };
}

const picture = (url: string | undefined) =>
  url?.startsWith("https://static.tvmaze.com/") ? url : null;

const asItem = (show: Show): FoundItem => ({
  ref: String(show.id),
  title: show.name,
  subtitle:
    [
      show.premiered?.slice(0, 4),
      show.network?.name ?? show.webChannel?.name,
      show.genres?.slice(0, 3).join(", "),
    ]
      .filter(Boolean)
      .join(" · ") || null,
  imageUrl: picture(show.image?.medium),
  // The number says how much it's looked at now. One that's only been
  // announced is seldom what's meant.
  known: Math.max(0, ((show.weight ?? 0) - 50) / 50) * (show.premiered ? 1 : 0.5),
});

const MAX_FOUND = 8;
/** How many names completed elsewhere are looked up. */
const MAX_COMPLETED = 2;

/** The show Wikipedia knows by this name. */
async function showNamed(
  typed: string,
  { name, entity }: { name: string; entity: string | null },
  get: GetJson,
) {
  const asked = entity ? tvmazeId(entity, get).catch(() => null) : null;
  const named = await get<Show>(
    `${API}/singlesearch/shows?${new URLSearchParams({ q: name })}`,
  ).catch(() => null);
  if (named && typedMatch(name, named.name) === 4) return asItem(named);
  const id = await asked;
  if (!id) return null;
  const item = asItem(named?.id === Number(id) ? named : await get<Show>(`${API}/shows/${id}`));
  // Money Heist is listed by its own title, La Casa de Papel.
  return typedMatch(typed, name) > typedMatch(typed, item.title)
    ? { ...item, title: name, subtitle: [item.title, item.subtitle].filter(Boolean).join(" · ") }
    : item;
}

export const tvmaze: LookupSource = {
  /**
   * TVmaze finds whole words only ("breaking b" finds nothing there), so
   * Wikipedia completes the names of well-known shows meanwhile.
   */
  async search(query, get) {
    const names = showNames(query, get).catch(() => []);
    const shows = await get<{ show: Show }[]>(
      `${API}/search/shows?${new URLSearchParams({ q: query })}`,
    );
    const found = shows.map(({ show }) => asItem(show));
    const titled = new Set(found.map(({ title }) => words(title).join("")));
    // A well-known show of exactly that name needs no completing.
    const sure = found.some(
      ({ title, known = 0 }) => known >= 0.8 && typedMatch(query, title) === 4,
    );
    const missing = sure
      ? []
      : (await names).filter(({ name }) => !titled.has(words(name).join("")));
    const completed = await Promise.all(
      missing.slice(0, MAX_COMPLETED).map((one) => showNamed(query, one, get).catch(() => null)),
    );
    // Of shows that fit equally well, the most popular come first.
    const all = [...completed.filter((one) => one !== null), ...found].toSorted(
      (a, b) => (b.known ?? 0) - (a.known ?? 0),
    );
    const named = bestMatches(query, all, ({ title }) => ({ title }));
    // One found both ways stays where it fits best.
    const once = new Set<string>();
    return (named.length ? named : found)
      .filter(({ ref }) => !once.has(ref) && Boolean(once.add(ref)))
      .slice(0, MAX_FOUND);
  },

  async read(ref, get) {
    const show = await get<Show>(`${API}/shows/${ref}?embed[]=cast&embed[]=crew&embed[]=seasons`);
    const { cast = [], crew = [], seasons = [] } = show._embedded ?? {};
    const today = new Date().toISOString().slice(0, 10);
    const aired = seasons.filter(({ premiereDate }) => premiereDate && premiereDate <= today);
    const creators = crew.filter(({ type }) => type === "Creator").map(({ person }) => person.name);
    const details: Record<string, string> = {};
    if (show.premiered) details.year = show.premiered.slice(0, 4);
    if (show.genres?.length) details.genre = show.genres.join(", ");
    if (creators.length) details.creator = [...new Set(creators)].join(", ");
    if (cast.length) {
      details.cast = [...new Set(cast.map(({ person }) => person.name))].slice(0, 6).join(", ");
    }
    if (aired.length) details.seasons = String(aired.length);
    return {
      title: show.name,
      description: shorten(plain(show.summary), 800) || null,
      details,
      imageUrl: picture(show.image?.original ?? show.image?.medium),
      url: show.url,
      source: "TVmaze",
    };
  },
};
