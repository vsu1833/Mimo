import type { ItemDetails } from "@/features/library/details";

/**
 * Place locations from saved details only. Nothing here looks anything up or
 * guesses: no coordinates means no pin, and directions fall back to the
 * address text the person saved.
 */

export interface Coordinates {
  lat: number;
  lng: number;
}

function asNumber(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** A pair of numbers as a location, if both are there and in range. */
export function toCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined,
): Coordinates | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null;
  // 0,0 is in the ocean: treat it as "unknown", not a real place.
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

/** Saved latitude and longitude, if both are present and in range. */
export function placeCoordinates(details: ItemDetails): Coordinates | null {
  return toCoordinates(asNumber(details.latitude), asNumber(details.longitude));
}

function text(details: ItemDetails, key: string) {
  const value = details[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** "Lisbon, Portugal", from the saved city and region (or nothing). */
export function placeArea(details: ItemDetails) {
  const parts = [text(details, "city"), text(details, "region")].filter(Boolean);
  return parts.length ? [...new Set(parts)].join(", ") : null;
}

/** A short location line for cards and lists: city/region, else the address. */
export function placeLocationLine(details: ItemDetails) {
  return placeArea(details) ?? text(details, "address");
}

/**
 * A directions link that opens the device's maps app (Google Maps on the
 * web and Android; iOS offers to open it in Maps or Google Maps). It uses
 * the saved coordinates, else the saved name and address. With neither an
 * address, a city nor coordinates, there's nothing reliable to route to.
 */
export function directionsUrl(name: string, details: ItemDetails) {
  const coords = placeCoordinates(details);
  let destination: string | null = null;
  if (coords) destination = `${coords.lat},${coords.lng}`;
  else {
    const address = text(details, "address");
    const area = placeArea(details);
    if (address || area) {
      const parts = [name.trim(), address, address && area && address.includes(area) ? null : area];
      destination = parts.filter(Boolean).join(", ");
    }
  }
  if (!destination) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

/** A `tel:` link for a saved phone number. */
export function telHref(phone: string | null | undefined) {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, "");
  return digits.replace(/\D/g, "").length >= 5 ? `tel:${digits}` : null;
}

/** A saved website as a safe http(s) link (as written). */
export function websiteHref(website: string | null | undefined) {
  if (!website) return null;
  try {
    const url = new URL(website);
    return url.protocol === "https:" || url.protocol === "http:" ? website : null;
  } catch {
    return null;
  }
}

/** "example.com" for a website link. */
export function websiteLabel(href: string) {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
}

/** Place kinds offered in the editor and map filters. Saved values can be anything. */
export const PLACE_CATEGORIES = [
  "Restaurant",
  "Café",
  "Bar",
  "Bakery",
  "Shop",
  "Hotel",
  "Attraction",
  "Museum",
  "Park",
  "Destination",
  "Other",
] as const;

/**
 * Groups a saved category ("Italian restaurant", "Coffee shop", "Hotel") into
 * one of the map's broad filters.
 */
export type PlaceGroup = "eat" | "stay" | "see" | "shop" | "other";

export const PLACE_GROUPS: { value: PlaceGroup; label: string }[] = [
  { value: "eat", label: "Food & drink" },
  { value: "stay", label: "Stays" },
  { value: "see", label: "Sights" },
  { value: "shop", label: "Shops" },
  { value: "other", label: "Other" },
];

export function placeGroup(category: string | null | undefined): PlaceGroup {
  const value = (category ?? "").toLowerCase();
  if (!value) return "other";
  if (
    /restaurant|caf[eé]|coffee|bar\b|pub|bakery|bistro|food|eat|diner|pizz|brewer|wine|tea|dessert|ice cream|brunch/.test(
      value,
    )
  )
    return "eat";
  if (/hotel|hostel|inn\b|lodg|resort|stay|b&b|bed and breakfast|apartment|guest/.test(value))
    return "stay";
  if (/shop|store|market|boutique|mall|book/.test(value)) return "shop";
  if (
    /attraction|museum|park|gallery|landmark|monument|beach|destination|city|view|church|castle|tour|garden|theat|zoo|trail|lake|mountain|island/.test(
      value,
    )
  )
    return "see";
  return "other";
}
