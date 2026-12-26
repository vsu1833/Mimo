import { z } from "zod";
import type { Sort } from "./query";
import type { SectionScope } from "./sections";
import {
  ITEM_STATUSES,
  ITEM_TYPES,
  itemTypeMeta,
  type ItemStatus,
  type ItemType,
} from "./item-types";
import { SOURCE_PLATFORMS, sourcePlatformLabels, type SourcePlatformId } from "./platforms";
import { cleanText } from "./schema";
import { VISIBILITIES } from "./visibility";

/**
 * Tags, collections and smart collection rules: validation shared by the
 * Server Actions and the forms. The database enforces the same limits.
 */

export const TAG_NAME_MAX = 40;
export const COLLECTION_NAME_MAX = 120;
export const COLLECTION_DESCRIPTION_MAX = 2000;
/** Most tags added in one go (e.g. "Add all" suggestions or a pasted list). */
export const TAGS_PER_REQUEST = 20;
export const ITEMS_PER_REQUEST = 200;

const uuid = z.uuid({ error: "That couldn't be found." });

/**
 * "  Weeknight   dinners " → "Weeknight dinners". Commas separate tags, so
 * they're removed. "#gift" is how the app writes the tag called gift.
 */
export function normalizeTagName(raw: string) {
  return cleanText(raw)
    .replace(/,/g, " ")
    .replace(/^[\s#]+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TAG_NAME_MAX);
}

/** Splits typed input like "vegan, quick dinners" into distinct tag names. */
export function splitTagNames(raw: string) {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const part of raw.split(",")) {
    const name = normalizeTagName(part);
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      names.push(name);
    }
  }
  return names.slice(0, TAGS_PER_REQUEST);
}

export const tagNameSchema = z
  .string()
  .transform(normalizeTagName)
  .pipe(z.string().min(1, "Give the tag a name.").max(TAG_NAME_MAX));

export const tagNamesSchema = z
  .array(z.string())
  .max(TAGS_PER_REQUEST, `Add up to ${TAGS_PER_REQUEST} tags at a time.`)
  .transform((names) => splitTagNames(names.join(",")))
  .pipe(z.array(z.string()).min(1, "Type a tag name."));

export const idSchema = uuid;
export const idListSchema = z.array(uuid).min(1).max(ITEMS_PER_REQUEST);

// -----------------------------------------------------------------------------
// Smart collection rules
// -----------------------------------------------------------------------------

/** A day that exists: "2026-13-45" looks right but can't be searched by. */
const date = z.iso.date("Pick a date.").refine((value) => value >= "1900-01-01", "Pick a date.");

export const smartRulesSchema = z
  .object({
    types: z.array(z.enum(ITEM_TYPES)).min(1).max(20).optional(),
    tags: z.array(uuid).min(1).max(10).optional(),
    platforms: z.array(z.enum(SOURCE_PLATFORMS)).min(1).max(20).optional(),
    favorite: z.boolean().optional(),
    savedWithinDays: z.number().int().min(1).max(3650).optional(),
    savedAfter: date.optional(),
    savedBefore: date.optional(),
    statuses: z.array(z.enum(ITEM_STATUSES)).min(1).max(4).optional(),
    genre: z
      .string()
      .transform((value) => value.replace(/\s+/g, " ").trim())
      .pipe(z.string().max(60, "Genres can be up to 60 characters."))
      .optional(),
  })
  .strict()
  .refine((rules) => Object.values(rules).some((value) => value !== undefined && value !== ""), {
    message: "Add at least one condition.",
  })
  .refine(
    (rules) => !rules.savedAfter || !rules.savedBefore || rules.savedAfter < rules.savedBefore,
    { message: "The start date must be before the end date.", path: ["savedBefore"] },
  )
  .transform((rules) => {
    // Distinct values, and no empty keys (the database rejects both).
    const out: SmartRules = {};
    if (rules.types) out.types = [...new Set(rules.types)];
    if (rules.tags) out.tags = [...new Set(rules.tags)];
    if (rules.platforms) out.platforms = [...new Set(rules.platforms)];
    if (rules.favorite !== undefined) out.favorite = rules.favorite;
    if (rules.savedWithinDays !== undefined) out.savedWithinDays = rules.savedWithinDays;
    if (rules.savedAfter) out.savedAfter = rules.savedAfter;
    if (rules.savedBefore) out.savedBefore = rules.savedBefore;
    if (rules.statuses) out.statuses = [...new Set(rules.statuses)];
    if (rules.genre) out.genre = rules.genre;
    return out;
  });

export interface SmartRules {
  types?: ItemType[];
  tags?: string[];
  platforms?: SourcePlatformId[];
  favorite?: boolean;
  savedWithinDays?: number;
  savedAfter?: string;
  savedBefore?: string;
  statuses?: ItemStatus[];
  /** Saves whose genre contains this text (films, shows, books, games). */
  genre?: string;
}

/** The rules as they'd be saved (empty conditions left out), or an error. */
export function finalRules(rules: SmartRules) {
  const parsed = smartRulesSchema.safeParse(rules);
  return parsed.success
    ? ({ ok: true, rules: parsed.data } as const)
    : ({ ok: false, error: parsed.error.issues[0]?.message ?? "Check the conditions." } as const);
}

/** Reads stored rules, dropping anything unexpected. */
export function parseSmartRules(raw: unknown): SmartRules | null {
  const parsed = smartRulesSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Words for each status. When the rules are about one kind of save that has
 * its own wording (recipes: want to try / tried; places: want to visit /
 * visited), that wording is used.
 */
export function statusLabelsFor(types: readonly ItemType[] | undefined) {
  const own = types?.length === 1 ? itemTypeMeta[types[0]].status : undefined;
  return {
    saved: own?.saved ?? "Not started",
    in_progress: own?.in_progress ?? "In progress",
    completed: own?.completed ?? "Finished",
    dropped: own?.dropped ?? "Dropped",
  } satisfies Record<ItemStatus, string>;
}

function list(words: string[]) {
  if (words.length <= 2) return words.join(" or ");
  return `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`;
}

function formatDay(day: string) {
  const parsed = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? day
    : parsed.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
}

/**
 * Plain-language summary of the rules, e.g.
 * ["Recipes", "tagged Vegetarian", "saved in the last 30 days"].
 */
export function describeRules(rules: SmartRules, tagNames: Map<string, string>) {
  const parts: string[] = [];
  parts.push(
    rules.types ? list(rules.types.map((type) => itemTypeMeta[type].plural)) : "Everything",
  );
  if (rules.tags) {
    const names = rules.tags.map((id) => tagNames.get(id) ?? "a deleted tag");
    parts.push(`tagged ${names.join(" and ")}`);
  }
  if (rules.platforms) {
    parts.push(`from ${list(rules.platforms.map((p) => sourcePlatformLabels[p]))}`);
  }
  if (rules.favorite !== undefined) parts.push(rules.favorite ? "favorites" : "not favorites");
  if (rules.savedWithinDays) {
    parts.push(
      `saved in the last ${rules.savedWithinDays === 1 ? "day" : `${rules.savedWithinDays} days`}`,
    );
  }
  if (rules.savedAfter) parts.push(`saved after ${formatDay(rules.savedAfter)}`);
  if (rules.savedBefore) parts.push(`saved before ${formatDay(rules.savedBefore)}`);
  if (rules.statuses) {
    const words = statusLabelsFor(rules.types);
    parts.push(list(rules.statuses.map((status) => words[status].toLowerCase())));
  }
  if (rules.genre) parts.push(`genre “${rules.genre}”`);
  return parts;
}

// -----------------------------------------------------------------------------
// Collections
// -----------------------------------------------------------------------------

export const visibilitySchema = z.enum(VISIBILITIES, { error: "Choose who can see it." });

export const collectionDetailsSchema = z.object({
  name: z
    .string()
    .transform((value) => cleanText(value).replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(1, "Give the collection a name.")
        .max(COLLECTION_NAME_MAX, `Keep the name under ${COLLECTION_NAME_MAX} characters.`),
    ),
  description: z
    .string()
    .transform((value) => cleanText(value).trim())
    .pipe(
      z
        .string()
        .max(
          COLLECTION_DESCRIPTION_MAX,
          `Keep the description under ${COLLECTION_DESCRIPTION_MAX} characters.`,
        ),
    )
    .transform((value) => value || null),
  visibility: visibilitySchema,
});

export type CollectionKind = "manual" | "smart";

/** The saves a collection page lists: hand-picked ones include archived saves. */
export function collectionScope(kind: CollectionKind): SectionScope {
  return kind === "smart" ? { state: "active" } : { state: "kept" };
}

/** Hand-picked collections show their own order unless another sort is chosen. */
export function collectionDefaultSort(kind: CollectionKind): Sort {
  return kind === "manual" ? "manual" : "recent";
}
