import { itemDetails, type DetailValue } from "@/features/library/details";
import {
  experienceOf,
  isLibraryType,
  type Experience,
  type ItemType,
} from "@/features/library/item-types";
import {
  assetUrl,
  itemHost,
  quoteAttribution,
  quoteSourceTitle,
  thumbnailCredit,
  thumbnailSize,
  type LibraryItem,
} from "@/features/library/types";
import { cleanPublicDetails, publicDetailLabel, type PublicDetails } from "./public-details";
import type { PublishInput } from "./schema";
import type { OwnPublication, PublicImage, PublicRecommendation } from "./types";

/**
 * What a saved item (or an existing recommendation whose item is gone) can
 * offer to a recommendation. Private fields are simply not here: the personal
 * note, tags, collections, progress and dates never reach this layer.
 */
export interface PublishSource {
  itemId: string | null;
  type: ItemType;
  title: string;
  description: string | null;
  /** What its owner thinks of it: written once, in their library. */
  review: string | null;
  rating: number | null;
  /** How far they are with it, where that says something to others. */
  experience: Experience | null;
  link: { url: string; host: string; source: string | null } | null;
  details: { key: string; label: string; value: DetailValue }[];
  /** The saved item's cover, shown only to its owner while choosing. */
  itemCover: PublicImage | null;
}

export const PUBLIC_DESCRIPTION_MAX = 5000;

function clipDescription(value: string | null | undefined) {
  const text = value?.trim();
  if (!text) return null;
  return text.length > PUBLIC_DESCRIPTION_MAX
    ? text.slice(0, PUBLIC_DESCRIPTION_MAX).trimEnd()
    : text;
}

function detailOptions(type: ItemType, details: PublicDetails) {
  return Object.entries(details).map(([key, value]) => ({
    key,
    label: publicDetailLabel(type, key),
    value,
  }));
}

function httpLink(value: string | null | undefined) {
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** The saved item's cover image, as its owner sees it, with whose it is. */
export function itemCoverImage(item: LibraryItem): PublicImage | null {
  const credit = thumbnailCredit(item);
  const thumb = item.files.find((file) => file.kind === "thumbnail");
  const size = thumbnailSize(item);
  if (thumb) {
    return {
      src: assetUrl(thumb.id),
      width: thumb.width ?? size?.width ?? null,
      height: thumb.height ?? size?.height ?? null,
      credit,
    };
  }
  if (httpLink(item.thumbnailUrl)) {
    return {
      src: item.thumbnailUrl!,
      width: size?.width ?? null,
      height: size?.height ?? null,
      credit,
    };
  }
  return null;
}

export function publishSourceFromItem(item: LibraryItem): PublishSource {
  const raw: Record<string, unknown> = { ...itemDetails(item) };
  if (item.type === "quote") {
    raw.attribution = quoteAttribution(item);
    raw.source_title = quoteSourceTitle(item);
  }
  const url = httpLink(item.canonicalUrl ?? item.originalUrl);
  const host = url ? (itemHost(item) ?? url.hostname.replace(/^www\./, "")) : null;
  const sourceName = (item.source?.trim() || host || "").slice(0, 120) || null;
  return {
    itemId: item.id,
    type: item.type,
    title: item.title.trim().slice(0, 300),
    description: clipDescription(
      item.type === "quote" ? (item.description ?? item.title) : item.description,
    ),
    review: item.review,
    rating: item.rating,
    experience: experienceOf(item.type, item.status),
    link: url && host ? { url: url.toString(), host, source: sourceName } : null,
    details: detailOptions(item.type, cleanPublicDetails(item.type, raw)),
    itemCover: itemCoverImage(item),
  };
}

/** When the saved item was deleted, a recommendation can only keep or drop what it has. */
export function publishSourceFromPublication(publication: OwnPublication): PublishSource {
  const url = httpLink(publication.sourceUrl);
  return {
    itemId: null,
    type: publication.type,
    title: publication.title,
    description: publication.description,
    review: publication.caption,
    rating: publication.rating,
    experience: publication.experience,
    link: url
      ? {
          url: url.toString(),
          host: url.hostname.replace(/^www\./, ""),
          source: publication.source,
        }
      : null,
    details: detailOptions(publication.type, publication.details),
    itemCover: null,
  };
}

export type CoverChoice = "keep" | "item" | "none";

/** The dialog's starting choices: for a new recommendation, or the current one. */
export function initialChoices(source: PublishSource, publication: OwnPublication | null) {
  if (publication) {
    return {
      title: publication.title,
      caption: source.review ?? "",
      includeDescription: Boolean(publication.description),
      description: publication.description ?? source.description ?? "",
      rating: source.rating,
      showRating: publication.showsRating,
      showExperience: publication.showsExperience,
      includeLink: Boolean(publication.sourceUrl && source.link),
      details: source.details
        .map((option) => option.key)
        .filter((key) => key in publication.details),
      cover: (publication.cover ? "keep" : "none") as CoverChoice,
    };
  }
  return {
    title: source.title,
    caption: source.review ?? "",
    includeDescription: Boolean(source.description),
    description: source.description ?? "",
    rating: source.rating,
    showRating: true,
    showExperience: true,
    includeLink: Boolean(source.link),
    details: source.details.map((option) => option.key),
    cover: (source.itemCover ? "item" : "none") as CoverChoice,
  };
}

export type PublishChoices = ReturnType<typeof initialChoices>;

/** Choices → the action's input. */
export function choicesToInput(choices: PublishChoices): PublishInput {
  return {
    title: choices.title,
    caption: choices.caption,
    description: choices.includeDescription ? choices.description : null,
    rating: choices.rating,
    showRating: choices.showRating,
    showExperience: choices.showExperience,
    includeLink: choices.includeLink,
    details: choices.details,
    cover: choices.cover,
  };
}

/**
 * What only becomes public when it's picked by hand: where someone's place is
 * and how to reach it, and the recipe itself, which may be somebody else's.
 */
const ASK_FIRST = new Set([
  "address",
  "website",
  "phone",
  "hours",
  "ingredients",
  "instructions",
  "exercises",
  "steps",
]);

/**
 * What goes with a review that's shared with one switch: enough to recognise
 * the thing by. The form (`PublishDialog`) is there for anything else.
 */
export function communityInput(item: LibraryItem): PublishInput {
  const choices = initialChoices(publishSourceFromItem(item), null);
  // A film's synopsis came with it. What describes a place, a dish or a picture
  // may be in the person's own words, which weren't written for others.
  const theirWords =
    item.lockedFields.includes("description") ||
    !isLibraryType(item.type) ||
    item.type === "place" ||
    item.type === "recipe";
  return choicesToInput({
    ...choices,
    // A quote is its text.
    includeDescription: choices.includeDescription && (item.type === "quote" || !theirWords),
    details: choices.details.filter((key) => !ASK_FIRST.has(key)),
  });
}

/**
 * The public fields to store. Values come from the source (the saved item as
 * it is now), never from the browser; the browser only says which to keep.
 */
export function buildPublication(source: PublishSource, input: PublishInput) {
  const chosen = new Set(input.details);
  const details: PublicDetails = {};
  for (const option of source.details) {
    if (chosen.has(option.key)) details[option.key] = option.value;
  }
  const link = input.includeLink ? source.link : null;
  return {
    type: source.type,
    title: input.title,
    caption: input.caption,
    description: input.description,
    rating: input.showRating ? input.rating : null,
    shows_rating: input.showRating,
    shows_experience: input.showExperience,
    source_url: link?.url ?? null,
    source: link ? link.source : null,
    details,
  };
}

/** What the public card will show, for the live preview. */
export function previewRecommendation(
  source: PublishSource,
  choices: PublishChoices,
  author: PublicRecommendation["author"],
  publication: OwnPublication | null,
): PublicRecommendation {
  const input = choicesToInput(choices);
  const built = buildPublication(source, {
    ...input,
    title: input.title.trim() || source.title,
    caption: input.caption?.trim() || null,
    description: input.description?.trim() || null,
  });
  return {
    id: publication?.id ?? "preview",
    type: built.type,
    title: built.title,
    caption: built.caption,
    description: built.description,
    rating: built.rating,
    experience: choices.showExperience ? source.experience : null,
    sourceUrl: built.source_url,
    source: built.source,
    details: built.details,
    publishedAt: publication?.publishedAt ?? null,
    cover:
      choices.cover === "keep"
        ? (publication?.cover ?? null)
        : choices.cover === "item"
          ? source.itemCover
          : null,
    author,
    featuredPosition: publication?.featuredPosition ?? null,
    likes: 0,
    comments: 0,
  };
}
