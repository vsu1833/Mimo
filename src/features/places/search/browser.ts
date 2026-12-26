import { directOrServer, publicJson } from "@/lib/public-json";
import { postJson } from "@/lib/own-api";
import { typedMatch, words } from "@/lib/text-match";
import { suggestedPlaces, suggestUrl, type PhotonFeature } from "./photon";
import { mergePlaces } from "./query";
import type { FoundPlace, PlaceExtras, SearchArea, SearchResponse } from "./types";

/** Finding places from the browser. */

/** What's been typed so far, answered quickly. */
export const suggestPlaces = (query: string, signal: AbortSignal) =>
  directOrServer<FoundPlace[], SearchResponse>({
    service: "places",
    signal,
    direct: async () => {
      const get = publicJson(signal);
      const { features = [] } = await get<{ features?: PhotonFeature[] }>(suggestUrl(query));
      return suggestedPlaces(query, features);
    },
    path: "/api/places/search",
    body: { query, source: "osm" },
    pick: ({ places }) => places,
  });

const WIKIPEDIA = "https://en.wikipedia.org/w/api.php";

/**
 * What was probably meant by a misspelt name. Some place somewhere really is
 * called "Eifel tower", so Photon looks no further; Wikipedia knows better.
 */
export async function placesMeant(query: string, signal: AbortSignal): Promise<FoundPlace[]> {
  const asked = new URLSearchParams({
    action: "opensearch",
    search: query,
    limit: "3",
    profile: "fuzzy",
    redirects: "resolve",
    format: "json",
  });
  const [, names = []] = await publicJson(signal)<[string, string[]?]>(`${WIKIPEDIA}?${asked}`);
  // All of it was typed, only spelled differently. Otherwise it's something else.
  const meant = names.find(
    (name) => typedMatch(query, name) === 1 && words(name).length === words(query).length,
  );
  return meant ? suggestPlaces(meant, signal) : [];
}

export interface ClosePlaces {
  places: FoundPlace[];
  area: SearchArea | null;
  otherAreas: SearchArea[];
  /** How many of the two sources couldn't be reached. */
  failures: number;
}

/**
 * Looks more closely, around the town that was named, in OpenStreetMap and in
 * Overture. It takes a few seconds, so what each finds is shown as it comes.
 */
export async function searchClosely(
  query: string,
  area: SearchArea | null,
  signal: AbortSignal,
  show: (found: ClosePlaces) => void,
): Promise<ClosePlaces> {
  const found: Partial<Record<"osm" | "overture", SearchResponse>> = {};
  let failures = 0;
  const sofar = (): ClosePlaces => {
    const best = found.overture?.places.length ? found.overture : (found.osm ?? found.overture);
    return {
      places: mergePlaces(found.osm?.places ?? [], found.overture?.places ?? []),
      area: best?.area ?? area,
      otherAreas: best?.otherAreas ?? [],
      failures,
    };
  };
  await Promise.all(
    (["osm", "overture"] as const).map(async (source) => {
      try {
        found[source] = await postJson<SearchResponse>(
          "/api/places/search",
          { query, source, area },
          signal,
        );
      } catch {
        failures += 1;
      }
      if (!signal.aborted) show(sofar());
    }),
  );
  return sofar();
}

const NO_EXTRAS: PlaceExtras = { photo: null, phone: null, website: null, hours: null };

/** A photo, hours and contact details. Doing without them is fine. */
export const readExtras = (place: FoundPlace, signal: AbortSignal) =>
  postJson<PlaceExtras>(
    "/api/places/details",
    { osm: place.osm, website: place.website },
    signal,
  ).catch(() => NO_EXTRAS);
