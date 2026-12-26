/** A town, district or neighborhood a search looks around. */
export interface SearchArea {
  name: string;
  /** "Goa, India" */
  region: string;
  lat: number;
  lng: number;
}

/** One place found by searching. Anything the sources don't know is null. */
export interface FoundPlace {
  key: string;
  name: string;
  category: string | null;
  address: string | null;
  city: string | null;
  region: string | null;
  lat: number;
  lng: number;
  phone: string | null;
  website: string | null;
  hours: string | null;
  /** Its OpenStreetMap id ("N123"), where more can be read about it. */
  osm: string | null;
  /** How well it matches, 0 to 1. */
  score: number;
  /** How well known this kind of place tends to be, 0 to 1. */
  known?: number;
}

export interface SearchResponse {
  places: FoundPlace[];
  /** Where it looked, and other places the words could have meant. */
  area: SearchArea | null;
  otherAreas: SearchArea[];
}

export interface PlacePhoto {
  url: string;
  /** Who made it and under which license, or the site it's from. */
  credit: string;
  link: string | null;
}

export interface PlaceExtras {
  photo: PlacePhoto | null;
  phone: string | null;
  website: string | null;
  hours: string | null;
}
