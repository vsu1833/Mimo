import { normalizeDetails, type ItemDetails } from "@/features/library/details";
import type { ItemType } from "@/features/library/item-types";
import { clean, htmlToText } from "./html";

/**
 * Maps schema.org JSON-LD (published by the site itself) to our item
 * types and details. This is real, structured data, so it's preferred over
 * AI extraction and needs no AI at all. Fields the page doesn't publish stay
 * empty.
 */

type Node = Record<string, unknown>;

export interface StructuredData {
  type: ItemType;
  title: string | null;
  description: string | null;
  author: string | null;
  publishedAt: string | null;
  imageUrl: string | null;
  details: ItemDetails;
  /** Full text the page published in structured form (e.g. articleBody). */
  text: string | null;
}

const PLACE_TYPES = new Set([
  "place",
  "localbusiness",
  "restaurant",
  "cafeorcoffeeshop",
  "barorpub",
  "bakery",
  "foodestablishment",
  "hotel",
  "lodgingbusiness",
  "touristattraction",
  "museum",
  "park",
  "store",
  "landmarksorhistoricalbuildings",
]);
const ARTICLE_TYPES = new Set([
  "article",
  "newsarticle",
  "blogposting",
  "reportagenewsarticle",
  "techarticle",
  "scholarlyarticle",
]);

function types(node: Node) {
  const raw = node["@type"];
  return (Array.isArray(raw) ? raw : [raw])
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.replace(/^.*[/:]/, "").toLowerCase());
}

/** Plain text from a JSON-LD value: strings, names of objects, lists of either. */
export function textOf(value: unknown, depth = 0): string | null {
  if (depth > 3 || value == null) return null;
  if (typeof value === "string") return clean(htmlToText(value)) || null;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    const parts = value.map((entry) => textOf(entry, depth + 1)).filter(Boolean);
    return parts.length ? [...new Set(parts)].slice(0, 5).join(", ") : null;
  }
  if (typeof value === "object") {
    const node = value as Node;
    return textOf(node.name ?? node.text ?? node["@value"], depth + 1);
  }
  return null;
}

function listOf(value: unknown): string[] {
  if (value == null) return [];
  if (typeof value === "string") {
    const text = htmlToText(value);
    return text.split(/\n+/).map(clean).filter(Boolean);
  }
  if (Array.isArray(value)) return value.flatMap(listOf);
  if (typeof value === "object") {
    const node = value as Node;
    // HowToSection: a named group of steps.
    if (node.itemListElement) return listOf(node.itemListElement);
    const text = textOf(node.text ?? node.name);
    return text ? [text] : [];
  }
  return [];
}

function imageOf(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return /^https?:\/\//.test(value) ? value : null;
  if (Array.isArray(value)) return imageOf(value[0]);
  if (typeof value === "object") return imageOf((value as Node).url ?? (value as Node).contentUrl);
  return null;
}

/** "PT1H20M" → "1 hr 20 min". */
export function formatDuration(value: unknown) {
  if (typeof value !== "string") return null;
  const match = value.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return clean(value) || null;
  const [, d, h, m] = match.map((part) => (part ? Number(part) : 0));
  const hours = d * 24 + h;
  const parts = [hours ? `${hours} hr` : "", m ? `${m} min` : ""].filter(Boolean);
  return parts.join(" ") || null;
}

/** recipeYield is often ["8", "8 slices"]: keep the most descriptive entry. */
function yieldOf(value: unknown) {
  if (Array.isArray(value)) {
    const entries = value.map((entry) => textOf(entry)).filter((entry): entry is string => !!entry);
    return entries.sort((a, b) => b.length - a.length)[0] ?? null;
  }
  return textOf(value);
}

function yearOf(value: unknown) {
  const text = textOf(value);
  return text?.match(/\b(1[89]\d\d|20\d\d)\b/)?.[1] ?? null;
}

function dateOf(value: unknown) {
  const text = textOf(value);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** One part of a schema.org PostalAddress (city, region...), if it's given separately. */
function partOf(value: unknown, key: string): string | null {
  if (!value || typeof value !== "object") return null;
  const node = (Array.isArray(value) ? value[0] : value) as Node;
  return node && typeof node === "object" ? textOf(node[key]) : null;
}

function addressOf(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return clean(value) || null;
  if (Array.isArray(value)) return addressOf(value[0]);
  if (typeof value === "object") {
    const node = value as Node;
    if (node.address) return addressOf(node.address);
    const parts = [
      node.streetAddress,
      node.addressLocality,
      node.addressRegion,
      node.postalCode,
      textOf(node.addressCountry),
    ]
      .map((part) => textOf(part))
      .filter(Boolean);
    return parts.length ? parts.join(", ") : textOf(node.name);
  }
  return null;
}

function priceOf(offers: unknown): string | null {
  const offer = Array.isArray(offers) ? offers[0] : offers;
  if (!offer || typeof offer !== "object") return null;
  const node = offer as Node;
  const price = node.price ?? node.lowPrice;
  if (price == null || price === "") return null;
  const currency = textOf(node.priceCurrency);
  return [currency, String(price)].filter(Boolean).join(" ");
}

function common(node: Node) {
  return {
    title: textOf(node.name ?? node.headline),
    description: textOf(node.description),
    author: textOf(node.author ?? node.creator),
    publishedAt: dateOf(node.datePublished ?? node.uploadDate ?? node.dateCreated),
    imageUrl: imageOf(node.image ?? node.thumbnailUrl),
  };
}

function fromNode(node: Node): StructuredData | null {
  const kinds = types(node);
  const has = (...names: string[]) => kinds.some((kind) => names.includes(kind));
  const base = common(node);
  const make = (type: ItemType, details: Record<string, unknown>, text: string | null = null) => ({
    ...base,
    type,
    details: normalizeDetails(type, details),
    text,
  });

  if (has("recipe")) {
    return make("recipe", {
      servings: yieldOf(node.recipeYield),
      prep_time: formatDuration(node.prepTime),
      cook_time: formatDuration(node.cookTime),
      total_time: formatDuration(node.totalTime),
      cuisine: textOf(node.recipeCuisine),
      ingredients: listOf(node.recipeIngredient ?? node.ingredients),
      instructions: listOf(node.recipeInstructions),
    });
  }
  if (has("product")) {
    return make("product", {
      brand: textOf(node.brand),
      price: priceOf(node.offers),
      availability: textOf((node.offers as Node | undefined)?.availability)?.replace(/^.*\//, ""),
    });
  }
  if (has("movie")) {
    return make("movie", {
      year: yearOf(node.datePublished ?? node.dateCreated),
      genre: textOf(node.genre),
      director: textOf(node.director),
      cast: textOf(node.actor),
      runtime: formatDuration(node.duration),
    });
  }
  if (has("tvseries")) {
    return make("tv_show", {
      year: yearOf(node.startDate ?? node.datePublished),
      genre: textOf(node.genre),
      creator: textOf(node.creator ?? node.director),
      cast: textOf(node.actor),
      seasons: textOf(node.numberOfSeasons),
    });
  }
  if (has("book")) {
    return make("book", {
      author: textOf(node.author),
      genre: textOf(node.genre),
      publisher: textOf(node.publisher),
      year: yearOf(node.datePublished),
      pages: textOf(node.numberOfPages),
      isbn: textOf(node.isbn),
    });
  }
  if (has("videogame", "videogameseries")) {
    return make("game", {
      platform: textOf(node.gamePlatform ?? node.operatingSystem),
      genre: textOf(node.genre),
      developer: textOf(node.author ?? node.creator ?? node.publisher),
      year: yearOf(node.datePublished),
    });
  }
  if (has("event", "musicevent", "festival", "sportsevent", "theaterevent")) {
    const location = node.location as Node | undefined;
    return make("event", {
      start_date: textOf(node.startDate),
      end_date: textOf(node.endDate),
      venue: textOf(location?.name ?? location),
      address: addressOf(location),
    });
  }
  if (kinds.some((kind) => PLACE_TYPES.has(kind))) {
    const geo = node.geo as Node | undefined;
    return make("place", {
      place_category: textOf(node.servesCuisine) ?? kinds.find((kind) => kind !== "place"),
      address: addressOf(node.address),
      city: partOf(node.address, "addressLocality"),
      region: partOf(node.address, "addressRegion") ?? partOf(node.address, "addressCountry"),
      latitude: textOf(geo?.latitude),
      longitude: textOf(geo?.longitude),
      website: typeof node.url === "string" ? node.url : null,
      phone: textOf(node.telephone),
      hours: textOf(node.openingHours),
    });
  }
  if (has("howto")) {
    return make("guide", { duration: formatDuration(node.totalTime), steps: listOf(node.step) });
  }
  if (has("exerciseplan")) {
    return make("workout", {
      duration: formatDuration(node.activityDuration),
      steps: listOf(node.step),
    });
  }
  if (has("videoobject")) {
    return make("video", {
      creator: textOf(node.author ?? node.creator),
      duration: formatDuration(node.duration),
      published: base.publishedAt?.slice(0, 10),
    });
  }
  if (kinds.some((kind) => ARTICLE_TYPES.has(kind))) {
    const body = typeof node.articleBody === "string" ? htmlToText(node.articleBody) : null;
    return make(
      "article",
      { author: base.author, published: base.publishedAt?.slice(0, 10) },
      body && body.length > 200 ? body.slice(0, 60_000) : null,
    );
  }
  return null;
}

/**
 * What a page says about the thing being saved. When the page describes
 * something else (an article about a book), whoever made the page isn't who
 * made that thing, so its author or creator doesn't carry over.
 */
export function detailsForType(type: ItemType, page: StructuredData): ItemDetails {
  const maker = page.type === type ? {} : { author: null, creator: null };
  return normalizeDetails(type, { ...page.details, ...maker });
}

/** Most specific item described by a page's JSON-LD, if any. */
export function structuredFromJsonLd(nodes: Record<string, unknown>[]): StructuredData | null {
  const priority: ItemType[] = [
    "recipe",
    "product",
    "movie",
    "tv_show",
    "book",
    "event",
    "place",
    "guide",
    "workout",
    "video",
    "article",
  ];
  const found = nodes.map(fromNode).filter((entry): entry is StructuredData => entry !== null);
  found.sort((a, b) => priority.indexOf(a.type) - priority.indexOf(b.type));
  return found[0] ?? null;
}
