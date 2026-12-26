/** Someone in it, or who made it. */
export interface Person {
  name: string;
  /** Who they play, or what they did. */
  role: string | null;
  photo: string | null;
  /** Their own page elsewhere. */
  url: string | null;
}

/**
 * What anyone can know about a film, show, book or game, beyond the few facts
 * a save keeps itself: who's in it, its trailers, where it is to be had. From
 * free, public sources; whatever they don't say is simply left out.
 */
export interface About {
  /** The day it came out ("2001-07-20"); null when no source has more than the year. */
  released: string | null;
  /** How long it takes. */
  minutes: number | null;
  /** Who showed it first, like a channel. */
  network: string | null;
  /** What it's given elsewhere, the way it's written there: "8.6", "96%". */
  scores: { by: string; score: string }[];
  /** Where it has a page of its own, to watch or to buy it. */
  services: { name: string; url: string }[];
  /** On YouTube. */
  trailers: { id: string; name: string }[];
  people: Person[];
  /** A picture from it, besides its poster. */
  scene: { url: string; width: number; height: number } | null;
  /** Its pages elsewhere. */
  links: { name: string; url: string }[];
  /** Who all of this comes from. */
  sources: { name: string; url: string }[];
}

export const NOTHING_KNOWN: About = {
  released: null,
  minutes: null,
  network: null,
  scores: [],
  services: [],
  trailers: [],
  people: [],
  scene: null,
  links: [],
  sources: [],
};
