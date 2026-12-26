import "server-only";
import { atMost, getJson, HOUR, pause, remember } from "@/lib/server/open-data";
import { likePhoton, type NominatimPlace, type PhotonFeature } from "./photon";
import { namesArea } from "./query";
import type { SearchArea } from "./types";

/** OpenStreetMap's own lookup service. It allows one request a second. */
const NOMINATIM = "https://nominatim.openstreetmap.org";

const oneAtATime = atMost(1);
let last = 0;

export function askNominatim<T>(path: "search" | "lookup", params: Record<string, string>) {
  return oneAtATime(async () => {
    await pause(Math.max(0, last + 1000 - Date.now()));
    last = Date.now();
    const query = new URLSearchParams({ ...params, format: "jsonv2" });
    return getJson<T[]>(`${NOMINATIM}/${path}?${query}`);
  });
}

interface Town {
  lat: string;
  lon: string;
  addresstype?: string;
  name?: string;
  namedetails?: Record<string, string> | null;
  address?: Record<string, string>;
}

const named = remember<SearchArea[]>("towns", 300, 24 * HOUR);

/** Towns of their own, rather than parts of one. */
const TOWNS = new Set(["city", "town", "municipality", "village"]);

/**
 * Towns with this name in any language, or this old one: best known first,
 * and suburbs that share the name after them.
 */
export const townsNamed = (typed: string) =>
  named(typed.toLowerCase(), async () => {
    const towns = await askNominatim<Town>("search", {
      q: typed,
      featureType: "settlement",
      namedetails: "1",
      addressdetails: "1",
      "accept-language": "en",
      limit: "6",
    });
    const own = (town: Town) => (TOWNS.has(town.addresstype ?? "") ? 0 : 1);
    return towns
      .sort((a, b) => own(a) - own(b))
      .flatMap((town) => {
        const region = [town.address?.state, town.address?.country].filter(Boolean).join(", ");
        const spot = { region, lat: Number(town.lat), lng: Number(town.lon) };
        const names = [town.name, ...Object.values(town.namedetails ?? {})];
        const called = names.some((name) => name && namesArea(typed, { ...spot, name }));
        return called && town.name ? [{ ...spot, name: town.name }] : [];
      });
  });

const found = remember<PhotonFeature[]>("nominatim-places", 300, 24 * HOUR);
/** About 40 km each way. */
const AROUND_DEGREES = 0.36;

/**
 * What has this name, anywhere or around a town, for when Photon can't be
 * asked. It knows whole words only.
 */
export function placesNamed(name: string, near: SearchArea | null = null) {
  const params: Record<string, string> = {
    q: name,
    addressdetails: "1",
    "accept-language": "en",
    limit: "15",
  };
  if (near) {
    const { lat, lng } = near;
    const d = AROUND_DEGREES;
    params.viewbox = [lng - d, lat + d, lng + d, lat - d].join(",");
    params.bounded = "1";
  }
  return found(JSON.stringify(params), async () =>
    (await askNominatim<NominatimPlace>("search", params)).map(likePhoton),
  );
}
