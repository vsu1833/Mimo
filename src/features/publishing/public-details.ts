import { DETAIL_FIELDS, type DetailValue } from "@/features/library/details";
import { itemTypeMeta, type Experience, type ItemType } from "@/features/library/item-types";

/**
 * Details a recommendation may share, per content type. The database enforces
 * the same list (`publication_detail_keys` in the Stage 10 migration), so a
 * field that isn't here can never be published. Coordinates are deliberately
 * absent: a pin can reveal where someone lives.
 */
export const PUBLIC_DETAIL_KEYS: Record<ItemType, readonly string[]> = {
  recipe: [
    "servings",
    "prep_time",
    "cook_time",
    "total_time",
    "cuisine",
    "ingredients",
    "instructions",
  ],
  place: ["place_category", "address", "city", "region", "website", "phone", "hours"],
  movie: ["year", "genre", "director", "cast", "runtime"],
  tv_show: ["year", "genre", "creator", "cast", "seasons"],
  book: ["author", "genre", "publisher", "year", "pages", "isbn"],
  game: ["platform", "genre", "developer", "year"],
  product: ["brand", "price", "availability"],
  workout: ["duration", "level", "exercises", "steps"],
  guide: ["duration", "steps"],
  event: ["start_date", "end_date", "venue", "address"],
  article: ["author", "published"],
  video: ["creator", "duration", "published"],
  social_post: ["author", "published"],
  quote: ["attribution", "source_title"],
  website: [],
  image: [],
  pdf: [],
  note: [],
};

/** Same limits as the database check. */
export const PUBLIC_DETAIL_TEXT_MAX = 500;
export const PUBLIC_DETAIL_LIST_MAX = 60;

export type PublicDetails = Record<string, DetailValue>;

const QUOTE_LABELS: Record<string, string> = {
  attribution: "Said by",
  source_title: "From",
};

/** Human label for a detail key, as on the saved item. */
export function publicDetailLabel(type: ItemType, key: string) {
  if (type === "quote") return QUOTE_LABELS[key] ?? key;
  return DETAIL_FIELDS[type]?.find((field) => field.key === key)?.label ?? key;
}

/** Ordered list rendering for steps and instructions. */
export function isOrderedDetail(type: ItemType, key: string) {
  return Boolean(DETAIL_FIELDS[type]?.find((field) => field.key === key)?.ordered);
}

function clip(value: string) {
  const trimmed = value.trim();
  return trimmed.length > PUBLIC_DETAIL_TEXT_MAX
    ? `${trimmed.slice(0, PUBLIC_DETAIL_TEXT_MAX - 1).trimEnd()}…`
    : trimmed;
}

/**
 * Keeps only allowed keys with non-empty string or string-list values, within
 * the database limits. Used for both the publish preview and the saved row.
 */
export function cleanPublicDetails(type: ItemType, details: Record<string, unknown>) {
  const allowed = PUBLIC_DETAIL_KEYS[type];
  const out: PublicDetails = {};
  for (const key of allowed) {
    const value = details[key];
    if (typeof value === "string" && value.trim()) out[key] = clip(value);
    else if (Array.isArray(value)) {
      const list = value
        .filter((entry): entry is string => typeof entry === "string" && Boolean(entry.trim()))
        .map(clip)
        .slice(0, PUBLIC_DETAIL_LIST_MAX);
      if (list.length) out[key] = list;
    }
  }
  return out;
}

function text(details: PublicDetails, key: string) {
  const value = details[key];
  return typeof value === "string" ? value : null;
}

/** Who made it / where it is, for the line under a title. */
export function recommendationByline(type: ItemType, details: PublicDetails) {
  switch (type) {
    case "movie":
      return text(details, "director") ? `Directed by ${text(details, "director")}` : null;
    case "tv_show":
      return text(details, "creator") ? `Created by ${text(details, "creator")}` : null;
    case "book":
    case "article":
      return text(details, "author") ? `by ${text(details, "author")}` : null;
    case "game":
      return text(details, "developer");
    case "video":
      return text(details, "creator");
    case "recipe":
      return text(details, "cuisine");
    case "place": {
      const area = [text(details, "city"), text(details, "region")].filter(Boolean);
      return area.length ? [...new Set(area)].join(", ") : text(details, "address");
    }
    case "product":
      return text(details, "brand");
    default:
      return null;
  }
}

/** One line saying what it is, for a card: "Book · Susanna Clarke", "Café · Lisbon". */
export function recommendationLine(type: ItemType, details: PublicDetails) {
  const { label } = itemTypeMeta[type];
  const [first, second] = {
    place: [text(details, "place_category") ?? label, recommendationByline(type, details)],
    recipe: [label, text(details, "total_time") ?? text(details, "cuisine")],
    book: [label, text(details, "author") ?? text(details, "year")],
    article: [label, text(details, "author")],
    movie: [label, text(details, "year")],
    tv_show: [label, text(details, "year")],
    game: [label, text(details, "platform") ?? text(details, "year")],
  }[type as string] ?? [
    label,
    recommendationByline(type, details) ?? recommendationFacts(type, details)[0],
  ];
  return [first, second].filter((part): part is string => Boolean(part));
}

const DID: Partial<Record<ItemType, Partial<Record<Experience, string>>>> = {
  movie: { completed: "watched" },
  tv_show: {
    in_progress: "is watching",
    completed: "finished",
    dropped: "stopped watching",
  },
  book: {
    in_progress: "is reading",
    completed: "finished",
    dropped: "stopped reading",
  },
  game: {
    in_progress: "is playing",
    completed: "finished",
    dropped: "stopped playing",
  },
  place: { completed: "visited" },
  recipe: { completed: "cooked" },
};

/** What someone did with it, to follow their name: "watched this", "is reading a book". */
export const whatTheyDid = (type: ItemType, experience: Experience | null, what = "this") =>
  `${(experience && DID[type]?.[experience]) ?? "shared"} ${what}`;

/** One of its kind: "a movie", "an article", "a TV show", "a PDF". */
export function oneOf(type: ItemType) {
  const { label } = itemTypeMeta[type];
  const name = /^[A-Z]{2}/.test(label) ? label : label.toLowerCase();
  return `${/^[aeio]/i.test(name) ? "an" : "a"} ${name}`;
}

/** Who said it and where: "Simone Weil, Letters". */
export function quoteSource(details: PublicDetails) {
  return (
    [text(details, "attribution"), text(details, "source_title")].filter(Boolean).join(", ") || null
  );
}

const FACT_KEYS: Partial<Record<ItemType, readonly string[]>> = {
  movie: ["year"],
  tv_show: ["year"],
  book: ["year"],
  game: ["year", "platform"],
  place: ["place_category"],
  recipe: ["total_time"],
  product: ["price"],
};

/** A game can be on every platform there is: "PC, Mac +5 more". */
function few(list: string, most = 3) {
  const parts = list.split(/,\s*/);
  return parts.length > most ? `${parts.slice(0, 2).join(", ")} +${parts.length - 2} more` : list;
}

/** Short facts for a card: year, platform, category. */
export function recommendationFacts(type: ItemType, details: PublicDetails) {
  return (FACT_KEYS[type] ?? []).flatMap((key) => {
    const value = text(details, key);
    return value ? [key === "platform" ? few(value) : value] : [];
  });
}

const BYLINE_KEYS: Partial<Record<ItemType, string>> = {
  movie: "director",
  tv_show: "creator",
  book: "author",
  article: "author",
  game: "developer",
  video: "creator",
  product: "brand",
};

/**
 * The lines around the title on a page about it, and the details they already
 * say, which needn't be listed again.
 */
export function recommendationHeading(
  type: ItemType,
  details: PublicDetails,
): { line: string[]; byline: string | null; said: string[] } {
  const { label } = itemTypeMeta[type];
  const byline = recommendationByline(type, details);
  if (type === "place") {
    const category = text(details, "place_category");
    const area = ["city", "region"].filter((key) => text(details, key));
    return {
      line: [category ?? label, byline].filter((part): part is string => Boolean(part)),
      byline: null,
      said: ["place_category", ...(area.length ? area : ["address"])],
    };
  }
  if (type === "recipe") {
    return {
      line: byline ? [label, byline] : [label],
      byline: null,
      said: ["cuisine", "servings", "prep_time", "cook_time", "total_time"],
    };
  }
  if (type === "quote")
    return { line: [label], byline: null, said: ["attribution", "source_title"] };
  const by = BYLINE_KEYS[type];
  return {
    line: [label, ...recommendationFacts(type, details)],
    byline,
    said: [...(FACT_KEYS[type] ?? []), ...(by ? [by] : [])],
  };
}
