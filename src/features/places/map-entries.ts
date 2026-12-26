import { itemDetails } from "@/features/library/details";
import { itemImage, type LibraryItem } from "@/features/library/types";
import { fold } from "@/lib/text-match";
import {
  directionsUrl,
  placeCoordinates,
  placeGroup,
  placeLocationLine,
  type PlaceGroup,
} from "./location";

/** What the map screen needs about one place (and nothing else). */
export interface MapEntry {
  id: string;
  title: string;
  image: string | null;
  category: string | null;
  group: PlaceGroup;
  location: string | null;
  coords: { lat: number; lng: number } | null;
  visited: boolean;
  favorite: boolean;
  rating: number | null;
  directions: string | null;
  /** What the map's search looks through: lower case, without accents. */
  searchText: string;
}

export function toMapEntry(item: LibraryItem): MapEntry {
  const details = itemDetails(item);
  const category = typeof details.place_category === "string" ? details.place_category : null;
  const location = placeLocationLine(details);
  const address = typeof details.address === "string" ? details.address : "";
  return {
    id: item.id,
    title: item.title,
    image: itemImage(item),
    category,
    group: placeGroup(category),
    location,
    coords: placeCoordinates(details),
    visited: item.status === "completed",
    favorite: item.favorite,
    rating: item.rating,
    directions: directionsUrl(item.title, details),
    searchText: fold(
      [item.title, category, location, address, item.notes, ...item.tags.map((t) => t.name)]
        .filter(Boolean)
        .join(" "),
    ),
  };
}
