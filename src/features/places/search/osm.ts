import "server-only";
import { atMost, getJson, HOUR, pause, remember } from "@/lib/server/open-data";
import { placesNamed, townsNamed } from "./nominatim";
import { join, PHOTON, toPlace, type PhotonFeature } from "./photon";
import { distance, matchScore, maybeArea, namesArea, splitQuery, type Split } from "./query";
import type { FoundPlace, SearchArea } from "./types";

/**
 * OpenStreetMap, searched more closely than suggestions do: which of the words
 * is the town is worked out, and the rest is looked for around it. Photon is
 * asked first; when it doesn't answer, Nominatim knows much of the same.
 */

/** It turns away more than a few requests at once. */
const inTurn = atMost(2);
const photon = remember<PhotonFeature[]>("photon-places", 300, 24 * HOUR);
const PHOTON_MS = 5000;
/** How long it gets before Nominatim is asked as well. */
const HEAD_START_MS = 1500;
/** When it can't be reached it's left alone for a while. */
const REST_MS = 60_000;
let restsUntil = 0;

function ask(params: [string, string][]) {
  const query = new URLSearchParams([...params, ["lang", "en"]]).toString();
  return photon(query, async () => {
    if (Date.now() < restsUntil) throw new Error("Photon isn't answering");
    try {
      const { features = [] } = await inTurn(() =>
        getJson<{ features?: PhotonFeature[] }>(`${PHOTON}?${query}`, PHOTON_MS),
      );
      return features;
    } catch (error) {
      restsUntil = Date.now() + REST_MS;
      throw error;
    }
  });
}

/** What Photon says, or Nominatim when that comes first. */
async function eitherOf(
  params: [string, string][],
  other: () => Promise<PhotonFeature[]>,
): Promise<PhotonFeature[]> {
  const first = ask(params);
  const answered = first.then(
    () => true,
    () => false,
  );
  if (await Promise.race([answered, pause(HEAD_START_MS)])) return first;
  return Promise.any([first, other()]);
}

/** Towns and neighborhoods with this name, and ones that may be meant by it. */
async function findAreas(typed: string) {
  const features = await ask([
    ["q", typed],
    ["limit", "8"],
    ["layer", "city"],
    ["layer", "district"],
    ["layer", "locality"],
  ]);
  const areas: SearchArea[] = [];
  const maybe: SearchArea[] = [];
  for (const { properties: p, geometry } of features) {
    if (!p.name) continue;
    const area = {
      name: p.name,
      region: join([p.city === p.name ? null : p.city, p.state, p.country]) ?? "",
      lat: geometry.coordinates[1],
      lng: geometry.coordinates[0],
    };
    const list = namesArea(typed, area) ? areas : maybeArea(typed, area) ? maybe : null;
    if (!list || list.some((o) => o.name === area.name && o.region === area.region)) continue;
    list.push(area);
  }
  return { areas, maybe };
}

export interface Reading {
  /** What to look for, without the town. */
  name: string;
  areas: SearchArea[];
}

/**
 * Reads a search as a name and, if it ends with one, a town. Which words are
 * the town is Photon's to say; what towns are called by it, Nominatim's (it
 * knows Goa's Vasco as Vasco da Gama, and Mumbai as Bombay).
 */
export async function readQuery(query: string): Promise<Reading> {
  const splits = splitQuery(query);
  if (!splits.length) return { name: query, areas: [] };
  const found = await Promise.race([
    Promise.all(splits.map((split) => findAreas(split.area))).catch(() => null),
    pause(HEAD_START_MS).then(() => null),
  ]);
  if (!found) return readSlowly(query, splits);
  const at = found.findIndex(({ areas }) => areas.length > 0);
  // Without one, the last word may still be another name for a town.
  const split = splits[at < 0 ? splits.length - 1 : at];
  const known = at < 0 ? found[splits.length - 1].maybe : [...found[at].areas, ...found[at].maybe];
  const towns = await townsNamed(split.area).catch(() => []);
  const areas: SearchArea[] = [];
  // Written as "name, town", even a loose match is meant as one.
  for (const area of [...towns, ...(at < 0 && splits.length > 1 ? [] : known)]) {
    if (areas.every((other) => distance(other, area) > SAME_TOWN_METERS)) areas.push(area);
  }
  return areas.length ? { name: split.name, areas } : { name: query, areas: [] };
}

/** How well a place answers a whole search, some of whose words may be in its address. */
const fitOf = (query: string, place: Omit<FoundPlace, "score">) =>
  matchScore(
    query,
    place.name,
    join([place.category, place.address, place.city, place.region], " "),
  );
const FITS = 0.7;

/**
 * The same without Photon. Each question takes a second, so first whether the
 * whole of it finds a place ("Leopold Cafe Mumbai"), then the longest ending
 * that names a town.
 */
async function readSlowly(query: string, splits: Split[]): Promise<Reading> {
  const whole = (await placesNamed(query).catch(() => [])).map(toPlace);
  if (whole.some((place) => place && fitOf(query, place) > FITS)) return { name: query, areas: [] };
  for (const split of splits) {
    const areas = await townsNamed(split.area).catch(() => []);
    if (areas.length) return { name: split.name, areas };
  }
  return { name: query, areas: [] };
}

const SAME_TOWN_METERS = 5000;

/** How far from a town's center its places can be. */
const NEARBY_METERS = 40_000;

/**
 * Looks for the whole search anywhere (in "Eiffel Tower", Tower isn't a town)
 * and, when it names a town, for the rest of it around there.
 */
export async function searchOsm(
  query: string,
  name: string,
  area: SearchArea | null,
): Promise<FoundPlace[]> {
  const asked = await Promise.all([
    eitherOf(
      [
        ["q", query],
        ["limit", "15"],
      ],
      () => placesNamed(query),
    ),
    area
      ? eitherOf(
          [
            ["q", name],
            ["limit", "20"],
            ["lat", String(area.lat)],
            ["lon", String(area.lng)],
            ["zoom", "13"],
          ],
          () => placesNamed(name, area),
        )
      : [],
  ]);
  return asked.flat().flatMap((feature) => {
    const place = toPlace(feature);
    if (!place) return [];
    // From 0 in the town itself to 1 at the edge of what counts as near it.
    const away = area ? distance(area, place) / NEARBY_METERS : 1;
    const score = Math.max(
      fitOf(query, place),
      away < 1 ? matchScore(name, place.name, place.category) * (1 - away * 0.2) : 0,
    );
    return score ? [{ ...place, score }] : [];
  });
}
