import "server-only";
import type { ItemDetails } from "@/features/library/details";
import { pause } from "@/lib/server/open-data";
import { getExtras } from "./extras";
import { readQuery, searchOsm } from "./osm";
import { matchScore } from "./query";
import type { PlacePhoto } from "./types";

/** Nobody is waiting for it, but nothing should run forever either. */
const LONGEST_MS = 20_000;

/**
 * Finds a public place by its name and town, the way someone searching for it
 * would, and says where it is. Only when there's no doubt: exactly that name,
 * in exactly that town.
 */
export async function findNamedPlace(
  name: string,
  { city, region }: ItemDetails,
): Promise<{ details: ItemDetails; photo: PlacePhoto | null } | null> {
  if (typeof city !== "string" || !city) return null;
  const look = async () => {
    const query = [name, city, typeof region === "string" ? region : null]
      .filter(Boolean)
      .join(", ");
    const { name: wanted, areas } = await readQuery(`${name}, ${city}`);
    const found = await searchOsm(query, areas.length ? wanted : name, areas[0] ?? null);
    const same = found
      .filter((place) => matchScore(name, place.name, null) === 1)
      .filter((place) => place.city && matchScore(city, place.city, null) > 0.9)
      .sort((a, b) => b.score - a.score)[0];
    if (!same) return null;
    const { photo, phone, website, hours } = await getExtras(same);
    const details: ItemDetails = {
      latitude: same.lat.toFixed(5),
      longitude: same.lng.toFixed(5),
    };
    const more = {
      place_category: same.category,
      address: same.address,
      region: same.region,
      website: same.website ?? website,
      phone: same.phone ?? phone,
      hours: same.hours ?? hours,
    };
    for (const [key, value] of Object.entries(more)) if (value) details[key] = value;
    return { details, photo };
  };
  return Promise.race([look(), pause(LONGEST_MS).then(() => null)]).catch(() => null);
}
