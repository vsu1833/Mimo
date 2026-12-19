/**
 * DESIGN FIXTURES — sample people, collections and activity.
 * All people are fictional. See `src/fixtures/content.ts`.
 */
import type { Activity, Collection, TasteBoardEntry, UserProfile } from "@/features/social/types";
import { fixtureImage, getSampleItems } from "./content";

export const sampleViewer: UserProfile = {
  id: "u-ava",
  name: "Ava Moreno",
  username: "ava",
  bio: "Cooking my way through Lisbon. Collector of good bread, quiet films and paper notebooks.",
  location: "Lisbon",
  cover: fixtureImage("cover-profile", "cover", "Illustrated landscape at golden hour"),
  stats: { followers: 1284, following: 312, recommendations: 86 },
};

export const samplePeople: UserProfile[] = [
  {
    id: "u-noor",
    name: "Noor Haddad",
    username: "noor.makes",
    bio: "Ceramics, flowers and long lunches.",
    location: "Porto",
    stats: { followers: 4820, following: 410, recommendations: 212 },
  },
  {
    id: "u-jun",
    name: "Jun Park",
    username: "junpark",
    bio: "Film nerd. Every Sunday is a double feature.",
    location: "Seoul",
    stats: { followers: 2310, following: 188, recommendations: 140 },
  },
  {
    id: "u-lena",
    name: "Lena Vogel",
    username: "lena.v",
    bio: "Slow travel and small hotels.",
    location: "Berlin",
    stats: { followers: 9120, following: 503, recommendations: 377 },
  },
  {
    id: "u-sam",
    name: "Sam Okafor",
    username: "samcooks",
    bio: "Weeknight cooking for people who hate dishes.",
    location: "London",
    stats: { followers: 15400, following: 220, recommendations: 510 },
  },
  {
    id: "u-priya",
    name: "Priya Raman",
    username: "priya.reads",
    bio: "Reading 52 books this year. Currently on #47.",
    location: "Toronto",
    stats: { followers: 3075, following: 640, recommendations: 198 },
  },
];

/** A few recent saves per person, for discovery previews. */
export const samplePersonPreviews: Record<string, string[]> = {
  "u-noor": ["product-lamp", "post-dahlias", "product-tote"],
  "u-jun": ["film-paper-moons", "film-harbor-lights", "film-orchard"],
  "u-lena": ["place-miradouro", "article-lisbon", "image-kyoto"],
  "u-sam": ["recipe-cabbage", "video-dumplings", "recipe-miso-pasta"],
  "u-priya": ["book-salt-garden", "book-small-hours", "book-notes-light"],
};

export function getSamplePerson(id: string) {
  return id === sampleViewer.id ? sampleViewer : samplePeople.find((p) => p.id === id);
}

export const sampleCollections: Collection[] = [
  {
    id: "c-lisbon",
    title: "Lisbon, slowly",
    description: "Cafés, viewpoints and long lunches worth crossing the city for.",
    ownerId: "u-ava",
    itemIds: ["place-cafe-lumen", "place-miradouro", "place-taberna"],
    itemCount: 14,
    visibility: "public",
  },
  {
    id: "c-weeknight",
    title: "Weeknight dinners",
    description: "Under 45 minutes, one pan where possible.",
    ownerId: "u-ava",
    itemIds: ["recipe-miso-pasta", "recipe-cabbage", "video-dumplings"],
    itemCount: 23,
    visibility: "public",
  },
  {
    id: "c-rainy",
    title: "Films for rainy Sundays",
    ownerId: "u-jun",
    itemIds: ["film-paper-moons", "film-harbor-lights", "film-orchard"],
    itemCount: 9,
    visibility: "public",
  },
  {
    id: "c-nightstand",
    title: "On my nightstand",
    ownerId: "u-priya",
    itemIds: ["book-salt-garden", "book-small-hours", "book-notes-light"],
    itemCount: 7,
    visibility: "public",
  },
  {
    id: "c-studio",
    title: "Desk & studio",
    description: "Objects that make the work feel lighter.",
    ownerId: "u-noor",
    itemIds: ["product-lamp", "product-pourover", "product-tote"],
    itemCount: 11,
    visibility: "public",
  },
  {
    id: "c-bakes",
    title: "Weekend baking",
    ownerId: "u-ava",
    itemIds: ["recipe-buns", "place-aurora", "recipe-miso-pasta"],
    itemCount: 6,
    visibility: "private",
  },
];

export const sampleActivity: Activity[] = [
  {
    id: "a1",
    actorId: "u-sam",
    action: "recommended",
    itemId: "recipe-cabbage",
    comment: "The chili crisp is not optional. Makes a sad cabbage into a whole dinner.",
    at: "2026-12-16T18:10:00Z",
  },
  {
    id: "a2",
    actorId: "u-lena",
    action: "added-to-collection",
    itemId: "place-miradouro",
    collectionId: "c-lisbon",
    at: "2026-12-16T15:30:00Z",
  },
  {
    id: "a3",
    actorId: "u-jun",
    action: "recommended",
    itemId: "film-paper-moons",
    comment: "Quietly the best film I saw this year. Go in knowing nothing.",
    at: "2026-12-15T22:00:00Z",
  },
  {
    id: "a4",
    actorId: "u-priya",
    action: "created-collection",
    collectionId: "c-nightstand",
    at: "2026-12-15T09:00:00Z",
  },
  {
    id: "a5",
    actorId: "u-noor",
    action: "saved",
    itemId: "product-pourover",
    at: "2026-12-14T11:20:00Z",
  },
];

export const sampleTasteBoard: TasteBoardEntry[] = [
  { label: "Comfort recipe", itemId: "recipe-miso-pasta" },
  { label: "All-time film", itemId: "film-paper-moons" },
  { label: "Go-to café", itemId: "place-cafe-lumen" },
  { label: "Book I keep gifting", itemId: "book-small-hours" },
  { label: "Words to live by", itemId: "quote-attention" },
  { label: "Best view in town", itemId: "place-miradouro" },
];

/** Items the viewer has publicly recommended (shown on their profile). */
export const sampleRecommendationIds = [
  "recipe-buns",
  "place-livraria",
  "book-small-hours",
  "film-paper-moons",
  "product-tote",
  "place-cafe-lumen",
  "recipe-miso-pasta",
  "image-kyoto",
];

export const exploreCategories = [
  "For you",
  "Food & drink",
  "Places",
  "Film & TV",
  "Books",
  "Design",
  "Travel",
] as const;

export function getCollectionImages(collection: Collection) {
  return getSampleItems(collection.itemIds).flatMap((item) => (item.image ? [item.image] : []));
}

export function getSampleCollection(id: string) {
  return sampleCollections.find((collection) => collection.id === id);
}
