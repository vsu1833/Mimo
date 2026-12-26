import { oneApart, singular, words } from "@/lib/text-match";
import type { FoundPlace, SearchArea } from "./types";

/** Pure text matching for place search: no requests are made here. */

export interface Split {
  name: string;
  area: string;
}

const MAX_AREA_WORDS = 4;

/**
 * Ways to read a search as "name, then town": exactly as written with a comma
 * or "in"/"near", otherwise each possible ending, longest first.
 */
export function splitQuery(query: string): Split[] {
  const text = query.replace(/\s+/g, " ").trim();
  const written = text.match(/^(.+?)\s*,\s*(.+)$/) ?? text.match(/^(.+)\s(?:in|near)\s(.+)$/i);
  if (written) return [{ name: written[1].trim(), area: written[2].trim() }];
  const parts = text.split(" ");
  const splits: Split[] = [];
  for (let size = Math.min(MAX_AREA_WORDS, parts.length - 1); size > 0; size -= 1) {
    splits.push({ name: parts.slice(0, -size).join(" "), area: parts.slice(-size).join(" ") });
  }
  return splits;
}

/**
 * Whether typed words name this area. All of the area's own name must be
 * there ("den" isn't Den Haag), and the words must begin with the name and
 * end with it or its region ("Vasco da Gama Goa" is Vasco, in Goa).
 */
export function namesArea(typed: string, area: SearchArea) {
  const said = words(typed);
  const name = words(area.name);
  if (!said.length || !name.length || !name.every((word) => said.includes(word))) return false;
  const around = [...name, ...words(area.region)];
  return name.includes(said[0]) && around.includes(said[said.length - 1]);
}

/**
 * A weaker match: the words begin with the area's name, but say something it
 * doesn't ("Vasco da Gama", when the map calls the town Vasco).
 */
export function maybeArea(typed: string, area: SearchArea) {
  const said = words(typed);
  const name = words(area.name);
  return name.length > 0 && name.every((word, at) => said[at] === word);
}

/** The first of the phone numbers given, if it can be saved. */
export function firstPhone(value: string | null | undefined) {
  const phone = (value ?? "").split(/[;,]/)[0].trim();
  const digits = phone.replace(/\D/g, "").length;
  return /^\+?[\d\s().\-/]{5,30}$/.test(phone) && digits >= 5 ? phone : null;
}

/** Words that say what kind of place it is, not which one. */
const GENERIC = new Set(
  "the a and of restaurant restaurants cafe cafes hotel hotels bar bars shop shops".split(" "),
);

/** How well a place answers a search, from 0 (not at all) to 1. */
export function matchScore(query: string, name: string, category: string | null) {
  const all = words(query);
  const telling = all.filter((word) => !GENERIC.has(word));
  const wanted = telling.length ? telling : all;
  if (!wanted.length) return 0;
  const inName = words(name);
  const inCategory = words(category ?? "").map(singular);
  const joined = inName.join("");
  if (joined === all.join("") || joined === wanted.join("")) return 1;
  let total = 0;
  for (const word of wanted) {
    if (inName.some((other) => singular(other) === singular(word))) total += 0.95;
    else if (word.length >= 3 && inName.some((other) => other.startsWith(word))) total += 0.85;
    else if (word.length >= 5 && inName.some((other) => oneApart(word, other))) total += 0.75;
    else if (inCategory.includes(singular(word))) total += 0.5;
    else return 0;
  }
  // Of two that match, the one with less else in its name is closer.
  const extra = Math.max(inName.length - wanted.length, 0);
  return (total / wanted.length) * (1 - Math.min(extra, 5) * 0.02);
}

/** "indian_restaurant" → "Indian restaurant" */
export function categoryLabel(value: string | null | undefined) {
  const text = (value ?? "").replace(/_/g, " ").trim();
  if (!text || text === "yes") return null;
  return text[0].toUpperCase() + text.slice(1);
}

/** Meters between two spots. */
export function distance(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

/** "Alcântara, Lisbon, Portugal" */
export const placeLine = (place: Pick<FoundPlace, "address" | "city" | "region">) =>
  [...new Set([place.address, place.city, place.region].filter(Boolean))].join(", ");

const SAME_PLACE_METERS = 200;
export const MAX_RESULTS = 20;

/** The same name at about the same spot. */
export const samePlace = (a: FoundPlace, b: FoundPlace) =>
  words(a.name).join("") === words(b.name).join("") && distance(a, b) < SAME_PLACE_METERS;

/**
 * Joins results from several sources, best match first. The same place found
 * twice is shown once, with what each source knows.
 */
export function mergePlaces(...lists: FoundPlace[][]): FoundPlace[] {
  const merged: FoundPlace[] = [];
  for (const place of lists.flat()) {
    const at = merged.findIndex((other) => samePlace(other, place));
    if (at < 0) {
      merged.push(place);
      continue;
    }
    const known = merged[at];
    merged[at] = {
      ...known,
      category: known.category ?? place.category,
      address: known.address ?? place.address,
      city: known.city ?? place.city,
      region: known.region ?? place.region,
      phone: known.phone ?? place.phone,
      website: known.website ?? place.website,
      hours: known.hours ?? place.hours,
      osm: known.osm ?? place.osm,
      score: Math.max(known.score, place.score),
    };
  }
  return merged.sort((a, b) => b.score - a.score).slice(0, MAX_RESULTS);
}
