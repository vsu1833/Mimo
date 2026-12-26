import type { GetJson } from "../types";

/** The interface of Wikipedia, Wikibooks and Wikidata, which is the same for all of them. */
export const api = <T>(get: GetJson, site: string, params: Record<string, string>) =>
  get<T>(
    `https://${site}/w/api.php?${new URLSearchParams({ ...params, format: "json", formatversion: "2" })}`,
  );

interface Said {
  datavalue?: { value?: unknown };
}

/** One answer, like one of a film's actors, and what's said about that: the part they play. */
export interface Claim {
  rank?: string;
  mainsnak?: Said;
  qualifiers?: Record<string, Said[] | undefined>;
}
export type Claims = Record<string, Claim[] | undefined>;

/** The answers that count: the preferred ones if there are any, never one that was wrong. */
export function answers(claims: Claims, property: string) {
  const all = claims[property] ?? [];
  const best = all.filter((claim) => claim.rank === "preferred");
  return best.length ? best : all.filter((claim) => claim.rank !== "deprecated");
}

export const values = (claims: Claims, property: string) =>
  answers(claims, property)
    .map((claim) => claim.mainsnak?.datavalue?.value)
    .filter((value) => value !== undefined);

/** What's said about an answer itself. */
export const detail = (claim: Claim, property: string) =>
  claim.qualifiers?.[property]?.[0]?.datavalue?.value;

/** The other thing an answer points to. */
export const idOf = (value: unknown) => {
  const id = (value as { id?: unknown } | undefined)?.id;
  return typeof id === "string" ? id : null;
};

export const linked = (claims: Claims, property: string, max: number) =>
  values(claims, property)
    .map(idOf)
    .filter((id) => id !== null)
    .slice(0, max);

export interface Entity {
  id: string;
  claims: Claims;
}

/** Everything that's said about one thing, by its number or its page on Wikipedia. */
export async function readEntity(
  which: { id: string } | { page: string },
  get: GetJson,
): Promise<Entity | null> {
  const data = await api<{ entities?: Record<string, { id?: string; claims?: Claims }> }>(
    get,
    "www.wikidata.org",
    {
      action: "wbgetentities",
      ...("id" in which
        ? { ids: which.id }
        : { sites: "enwiki", titles: which.page, normalize: "1" }),
      props: "claims",
    },
  );
  const [entity] = Object.values(data.entities ?? {});
  return entity?.id && entity.claims ? { id: entity.id, claims: entity.claims } : null;
}

/** The one thing with this number somewhere else, like a film's at IMDb. */
export async function entityWith(property: string, value: string, get: GetJson) {
  const data = await api<{ query?: { search?: { title: string }[] } }>(get, "www.wikidata.org", {
    action: "query",
    list: "search",
    srsearch: `haswbstatement:"${property}=${value.replaceAll('"', "")}"`,
    srlimit: "2",
  });
  const found = data.query?.search ?? [];
  return found.length === 1 ? found[0].title : null;
}

export const DIRECTOR = "P57";
export const CAST = "P161";
export const GENRE = "P136";
export const DURATION = "P2047";
export const RELEASED = "P577";
export const PLATFORM = "P400";
export const DEVELOPER = "P178";
export const TVMAZE_ID = "P8600";
export const IMDB_ID = "P345";

const MINUTES = "http://www.wikidata.org/entity/Q7727";

/** How long it takes, in minutes. */
export function minutesOf(claims: Claims) {
  const lengths = values(claims, DURATION) as { amount?: string; unit?: string }[];
  const minutes = Number(lengths.find(({ unit }) => unit === MINUTES)?.amount);
  return minutes > 0 ? Math.round(minutes) : null;
}
