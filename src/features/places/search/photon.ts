import { bestMatches } from "@/lib/text-match";
import { categoryLabel, mergePlaces } from "./query";
import type { FoundPlace } from "./types";

/**
 * Reading what Photon (https://photon.komoot.io) says: OpenStreetMap, made
 * for searching while typing. Free, worldwide, no account.
 */
export const PHOTON = "https://photon.komoot.io/api/";

export interface PhotonFeature {
  properties: {
    osm_type?: string;
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    /** "house", "street", "district", "city", "state", "country"… */
    type?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    locality?: string;
    district?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
  };
  geometry: { coordinates: [number, number] };
}

export const join = (parts: (string | null | undefined)[], separator = ", ") =>
  [...new Set(parts.filter(Boolean))].join(separator) || null;

/** Things people visit, rather than roads, borders and buildings. */
const VISITABLE = new Set(
  "amenity tourism shop leisure historic natural man_made craft building railway aeroway".split(
    " ",
  ),
);
/** The few among rivers and borders. */
const ALSO_VISITABLE = new Set(["waterfall", "national_park", "protected_area"]);

/** Somewhere to go as a whole. A district or a county isn't. */
const WHOLE = new Set(
  "city town village hamlet island archipelago state province region country".split(" "),
);

/** What people anywhere look for, unlike a shop that happens to have some name. */
const SIGHTS = new Set(
  (
    "attraction museum gallery zoo aquarium theme_park nature_reserve stadium " +
    "waterfall national_park protected_area beach bay peak volcano valley cave_entrance " +
    "tower lighthouse bridge castle palace fort ruins monument archaeological_site " +
    "temple cathedral mosque tomb amphitheatre city island archipelago " +
    // A building with nothing to say but its name: the Taj Mahal.
    "yes"
  ).split(" "),
);
const REGIONS = new Set(["state", "province", "region", "country"]);

/** How well known a place of some kind tends to be. */
const knownAs = (kind: string) => (REGIONS.has(kind) ? 0.9 : SIGHTS.has(kind) ? 0.6 : 0.1);

export function toPlace({
  properties: p,
  geometry,
}: PhotonFeature): Omit<FoundPlace, "score"> | null {
  const key = p.osm_key ?? "";
  // Borders are named after what they surround: "state", "country".
  const isRegion = p.type === "state" || p.type === "country";
  const value =
    (isRegion && key === "boundary") || (p.osm_value === "province" && p.type === "city")
      ? p.type
      : p.osm_value;
  const isWhole = (key === "place" || isRegion) && WHOLE.has(value ?? "");
  const visitable = VISITABLE.has(key) || ALSO_VISITABLE.has(value ?? "");
  if (!p.name || !(visitable || isWhole)) return null;
  const [lng, lat] = geometry.coordinates;
  const osm = /^[NWR]$/.test(p.osm_type ?? "") && p.osm_id ? `${p.osm_type}${p.osm_id}` : null;
  const within = [p.state, p.country].filter((name) => !isWhole || name !== p.name);
  return {
    key: `osm:${osm ?? geometry.coordinates.join(",")}`,
    name: p.name,
    category: categoryLabel(value),
    address: join([join([p.housenumber, p.street], " "), p.locality ?? p.district, p.postcode]),
    city: isWhole ? null : (p.city ?? p.county ?? null),
    region: join(within),
    lat,
    lng,
    phone: null,
    website: null,
    hours: null,
    osm,
    known: knownAs(value ?? ""),
  };
}

/** What Nominatim, OpenStreetMap's own lookup service, says about a place. */
export interface NominatimPlace {
  lat: string;
  lon: string;
  osm_type?: string;
  osm_id?: number;
  category?: string;
  type?: string;
  addresstype?: string;
  name?: string;
  address?: Record<string, string>;
}

/** The same the way Photon says it. */
export function likePhoton(found: NominatimPlace): PhotonFeature {
  const { address = {}, addresstype = "" } = found;
  // Borders are of something: "boundary=administrative" of a state.
  const [osm_key, osm_value] =
    found.category === "boundary" && WHOLE.has(addresstype)
      ? ["place", addresstype]
      : [found.category, found.type];
  return {
    properties: {
      osm_type: found.osm_type?.[0].toUpperCase(),
      osm_id: found.osm_id,
      osm_key,
      osm_value,
      name: found.name,
      street: address.road,
      housenumber: address.house_number,
      postcode: address.postcode,
      district: address.neighbourhood ?? address.suburb,
      city: address.city ?? address.town ?? address.village,
      county: address.county,
      state: address.state,
      country: address.country,
    },
    geometry: { coordinates: [Number(found.lon), Number(found.lat)] },
  };
}

const MAX_SUGGESTED = 8;

/** Places for what's been typed so far, best first: by name, then by town. */
export function suggestedPlaces(query: string, features: PhotonFeature[]): FoundPlace[] {
  const found = features.map((feature) => toPlace(feature)).filter((place) => place !== null);
  const named = bestMatches(query, found, (place) => ({
    title: place.name,
    other: join([place.city, place.region, place.address, place.category], " "),
  }));
  // Found by a name in another language, it doesn't look like what was typed.
  const seen = new Set<string>();
  const ordered = (named.length ? named : found).filter((place) => {
    // Three villages of one name in one state can't be told apart here.
    const shown = join([place.name, place.category, place.address, place.city, place.region])!;
    if (seen.has(shown)) return false;
    seen.add(shown);
    return true;
  });
  return mergePlaces(
    ordered.map((place, at) => ({ ...place, score: 1 - at / (ordered.length + 1) })),
  ).slice(0, MAX_SUGGESTED);
}

export const suggestUrl = (query: string) =>
  `${PHOTON}?${new URLSearchParams({ q: query, limit: "15", lang: "en" })}`;
