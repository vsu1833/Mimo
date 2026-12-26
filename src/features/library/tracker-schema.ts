import { z } from "zod";
import { RATING_MAX } from "@/lib/rating";
import { DETAIL_ITEM_MAX, DETAIL_LIST_MAX, DETAIL_TEXT_MAX } from "./details";
import { ITEM_STATUSES } from "./item-types";
import { NOTES_MAX, TEXT_MAX, TITLE_MAX, cleanText } from "./schema";

/**
 * Validation for editing recipes and places, shared by the editors and the
 * Server Actions. Values that don't fit (a latitude of 200, a "website" that
 * isn't a web address) are rejected with a message rather than stored.
 */

const line = (max: number, label: string) =>
  z
    .string()
    .transform((value) => cleanText(value).replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max, `${label} can be up to ${max} characters.`));

const optionalLine = (max: number, label: string) =>
  line(max, label).transform((value) => value || null);

const longText = (max: number, label: string) =>
  z
    .string()
    .transform((value) => cleanText(value).trim())
    .pipe(z.string().max(max, `${label} can be up to ${max.toLocaleString("en-US")} characters.`))
    .transform((value) => value || null);

const listOf = (label: string, entry: string) =>
  z
    .array(z.string())
    .transform((values) =>
      values.map((value) => cleanText(value).replace(/\s+/g, " ").trim()).filter(Boolean),
    )
    .pipe(
      z
        .array(
          z
            .string()
            .max(DETAIL_ITEM_MAX, `Each ${entry} can be up to ${DETAIL_ITEM_MAX} characters.`),
        )
        .max(DETAIL_LIST_MAX, `${label} can have up to ${DETAIL_LIST_MAX} entries.`),
    );

const title = line(TITLE_MAX, "Name").pipe(z.string().min(1, "Add a name."));

export const recipeEditSchema = z.object({
  title,
  description: longText(TEXT_MAX, "Description"),
  notes: longText(NOTES_MAX, "Your notes"),
  servings: optionalLine(DETAIL_TEXT_MAX, "Servings"),
  prep_time: optionalLine(DETAIL_TEXT_MAX, "Prep time"),
  cook_time: optionalLine(DETAIL_TEXT_MAX, "Cook time"),
  total_time: optionalLine(DETAIL_TEXT_MAX, "Total time"),
  cuisine: optionalLine(DETAIL_TEXT_MAX, "Cuisine"),
  ingredients: listOf("Ingredients", "ingredient"),
  instructions: listOf("Instructions", "step"),
});

export type RecipeEditInput = z.input<typeof recipeEditSchema>;

const coordinate = (limit: number, label: string) =>
  optionalLine(40, label).refine(
    (value) =>
      value === null || (/^-?\d{1,3}(\.\d+)?$/.test(value) && Math.abs(Number(value)) <= limit),
    `${label} must be a number between -${limit} and ${limit}.`,
  );

export const placeEditSchema = z
  .object({
    title,
    description: longText(TEXT_MAX, "Description"),
    notes: longText(NOTES_MAX, "Your notes"),
    place_category: optionalLine(DETAIL_TEXT_MAX, "Category"),
    address: optionalLine(DETAIL_TEXT_MAX, "Address"),
    city: optionalLine(DETAIL_TEXT_MAX, "City"),
    region: optionalLine(DETAIL_TEXT_MAX, "Region"),
    latitude: coordinate(90, "Latitude"),
    longitude: coordinate(180, "Longitude"),
    website: optionalLine(DETAIL_TEXT_MAX, "Website").refine((value) => {
      if (value === null) return true;
      try {
        const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
        return (
          (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".")
        );
      } catch {
        return false;
      }
    }, "Enter a web address, like example.com."),
    phone: optionalLine(40, "Phone").refine(
      (value) =>
        value === null ||
        (/^\+?[\d\s().\-/]{5,30}$/.test(value) && value.replace(/\D/g, "").length >= 5),
      "Enter a phone number using digits, spaces and + ( ) - only.",
    ),
    hours: optionalLine(DETAIL_TEXT_MAX, "Opening hours"),
  })
  .refine((value) => (value.latitude === null) === (value.longitude === null), {
    message: "Add both latitude and longitude, or neither.",
    path: ["longitude"],
  });

export type PlaceEditInput = z.input<typeof placeEditSchema>;

export const RATING_RANGE = `Ratings go from 1 to ${RATING_MAX}.`;
export const ratingSchema = z.union([z.literal(null), z.number().int().min(1).max(RATING_MAX)], {
  message: RATING_RANGE,
});

/** A day (YYYY-MM-DD) from 1900 up to tomorrow (time zones), when given. */
export const completedOnSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.")
  .refine((value) => {
    const day = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) return false;
    const tomorrow = Date.now() + 36 * 60 * 60 * 1000;
    return value >= "1900-01-01" && day.getTime() <= tomorrow;
  }, "Choose a date that isn't in the future.")
  .nullable();

export const progressSchema = z.object({
  status: z.enum(ITEM_STATUSES),
  completedOn: completedOnSchema.optional(),
});

export type ProgressInput = z.input<typeof progressSchema>;

// -----------------------------------------------------------------------------
// Films, TV shows, books and games
// -----------------------------------------------------------------------------

export const MEDIA_TYPES = ["movie", "tv_show", "book", "game"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export function isMediaType(value: unknown): value is MediaType {
  return typeof value === "string" && (MEDIA_TYPES as readonly string[]).includes(value);
}

/** Common platforms offered when editing a game; others can be typed in. */
export const GAME_PLATFORMS = [
  "PC",
  "Mac",
  "PlayStation 5",
  "PlayStation 4",
  "Xbox Series X|S",
  "Xbox One",
  "Nintendo Switch 2",
  "Nintendo Switch",
  "Steam Deck",
  "iOS",
  "Android",
] as const;
export const PLATFORM_MAX = 12;
export const PLATFORM_NAME_MAX = 40;

/** Furthest year a release can be in the future (announced films and games). */
export const YEAR_AHEAD = 10;

const year = (label: string) =>
  optionalLine(10, label).refine((value) => {
    if (value === null) return true;
    if (!/^\d{4}$/.test(value)) return false;
    const number = Number(value);
    return number >= 1000 && number <= new Date().getFullYear() + YEAR_AHEAD;
  }, `${label} must be a year, like 2024.`);

const wholeNumber = (label: string, min: number, max: number) =>
  optionalLine(12, label)
    .transform((value) => (value === null ? null : value.replace(/[,\s]/g, "")))
    .refine(
      (value) =>
        value === null || (/^\d+$/.test(value) && Number(value) >= min && Number(value) <= max),
      `${label} must be a whole number from ${min} to ${max.toLocaleString("en-US")}.`,
    );

const text = (label: string) => optionalLine(DETAIL_TEXT_MAX, label);

export const mediaTitleSchema = line(TITLE_MAX, "Title").pipe(z.string().min(1, "Add a title."));

const common = {
  title: mediaTitleSchema,
  description: longText(TEXT_MAX, "Synopsis"),
  notes: longText(NOTES_MAX, "Your notes"),
};

export const movieEditSchema = z.object({
  ...common,
  year: year("Release year"),
  genre: text("Genre"),
  director: text("Director"),
  cast: text("Cast"),
  runtime: optionalLine(40, "Runtime"),
});

export const tvShowEditSchema = z.object({
  ...common,
  year: year("First aired"),
  genre: text("Genre"),
  creator: text("Created by"),
  cast: text("Cast"),
  seasons: wholeNumber("Seasons", 1, 200),
});

export const bookEditSchema = z.object({
  ...common,
  author: text("Author"),
  genre: text("Genre"),
  publisher: text("Publisher"),
  year: year("Published"),
  pages: wholeNumber("Pages", 1, 100000),
  isbn: optionalLine(20, "ISBN")
    .transform((value) => (value === null ? null : value.replace(/[\s-]/g, "").toUpperCase()))
    .refine(
      (value) => value === null || /^(\d{9}[\dX]|\d{13})$/.test(value),
      "An ISBN has 10 or 13 digits.",
    ),
});

export const gameEditSchema = z.object({
  ...common,
  platforms: z
    .array(z.string())
    .transform((values) => [
      ...new Set(
        values.map((value) => cleanText(value).replace(/\s+/g, " ").trim()).filter(Boolean),
      ),
    ])
    .pipe(
      z
        .array(
          z
            .string()
            .max(PLATFORM_NAME_MAX, `Platform names can be up to ${PLATFORM_NAME_MAX} characters.`)
            .refine((value) => !value.includes(","), "Add one platform at a time."),
        )
        .max(PLATFORM_MAX, `Choose up to ${PLATFORM_MAX} platforms.`),
    ),
  genre: text("Genre"),
  developer: text("Developer"),
  year: year("Released"),
});

export const mediaEditSchemas = {
  movie: movieEditSchema,
  tv_show: tvShowEditSchema,
  book: bookEditSchema,
  game: gameEditSchema,
} as const;

export type MediaEditInput = {
  [T in MediaType]: { type: T } & z.input<(typeof mediaEditSchemas)[T]>;
}[MediaType];

const count = (min: number, max: number, label: string) =>
  z
    .number({ message: `${label} must be a number.` })
    .int(`${label} must be a whole number.`)
    .min(min, `${label} must be at least ${min}.`)
    .max(max, `${label} can be at most ${max.toLocaleString("en-US")}.`)
    .nullable()
    .optional();

/**
 * Lightweight progress kept in `metadata.progress`: the season and episode
 * you're on, or the page (or percentage) you've read to. The database checks
 * the same ranges.
 */
export const mediaProgressSchema = z
  .object({
    season: count(1, 200, "Season"),
    episode: count(1, 2000, "Episode"),
    page: count(0, 100000, "Page"),
    percent: count(0, 100, "Percentage"),
  })
  .strict()
  .refine((value) => value.page == null || value.percent == null, {
    message: "Track pages or a percentage, not both.",
    path: ["percent"],
  });

export type MediaProgressInput = z.input<typeof mediaProgressSchema>;
