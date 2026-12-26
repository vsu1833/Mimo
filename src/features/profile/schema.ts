import { z } from "zod";
import { MAX_INTERESTS, interestIds } from "./interests";

/**
 * Profile validation shared by the browser (instant feedback) and Server
 * Actions (authoritative). The database repeats the same rules as CHECK
 * constraints, so no path can store invalid data.
 */

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
export const DISPLAY_NAME_MAX = 50;
export const BIO_MAX = 280;
export const LOCATION_MAX = 60;
export const URL_MAX = 200;
export const MAX_SOCIAL_LINKS = 4;

/** Mirrors `public.is_reserved_username` in the database. */
const reservedUsernames = new Set([
  "about", "account", "admin", "administrator", "api", "app", "auth", "billing",
  "blog", "collections", "community", "contact", "design-system", "explore", "help",
  "home", "keepsake", "library", "login", "logout", "map", "me", "mimi", "mod",
  "moderator", "new", "null", "onboarding", "privacy", "profile", "root", "save",
  "saved", "settings", "signup", "staff", "support", "system", "terms", "undefined",
  "user", "users", "www",
]); // prettier-ignore

/** Lowercases and trims, and drops a leading "@" people often type. */
export function normalizeUsername(value: string) {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

export const usernameSchema = z
  .string({ error: "Choose a username." })
  .transform(normalizeUsername)
  .pipe(
    z
      .string()
      .min(USERNAME_MIN, `Use at least ${USERNAME_MIN} characters.`)
      .max(USERNAME_MAX, `Use at most ${USERNAME_MAX} characters.`)
      .regex(/^[a-z0-9_]+$/, "Use only letters, numbers and underscores.")
      .refine((value) => !reservedUsernames.has(value), "That username is reserved.")
      .refine((value) => !/^user_[0-9a-f]{10}$/.test(value), "Choose a username of your own."),
  );

/** Collapses runs of whitespace and trims. */
const singleLine = (value: string) => value.replace(/\s+/g, " ").trim();

export const displayNameSchema = z
  .string({ error: "Enter your name." })
  .transform(singleLine)
  .pipe(
    z
      .string()
      .min(1, "Enter your name.")
      .max(DISPLAY_NAME_MAX, `Use at most ${DISPLAY_NAME_MAX} characters.`),
  );

/** Optional text: empty strings become null so the column is cleared. */
const optionalText = (max: number, message: string, transform: (v: string) => string) =>
  z
    .string()
    .optional()
    .transform((value) => {
      const cleaned = transform(value ?? "");
      return cleaned.length > 0 ? cleaned : null;
    })
    .pipe(z.string().max(max, message).nullable());

export const bioSchema = optionalText(
  BIO_MAX,
  `Keep your bio under ${BIO_MAX} characters.`,
  // Keep line breaks, but no more than one blank line in a row.
  (value) =>
    value
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
);

export const locationSchema = optionalText(
  LOCATION_MAX,
  `Use at most ${LOCATION_MAX} characters.`,
  singleLine,
);

/** Adds https:// when people paste "example.com". Only http(s) is accepted. */
export function normalizeUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

const urlSchema = z
  .string()
  .max(URL_MAX, `Use at most ${URL_MAX} characters.`)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".");
    } catch {
      return false;
    }
  }, "Enter a valid web address, like example.com.");

export const websiteSchema = z
  .string()
  .optional()
  .transform((value) => normalizeUrl(value ?? "") || null)
  .pipe(urlSchema.nullable());

export const socialLinksSchema = z
  .array(z.string())
  .optional()
  .transform((values) => (values ?? []).map(normalizeUrl).filter(Boolean))
  .pipe(z.array(urlSchema).max(MAX_SOCIAL_LINKS, `Add at most ${MAX_SOCIAL_LINKS} links.`))
  .transform((values) => [...new Set(values)]);

export const interestsSchema = z
  .array(z.enum(interestIds, { error: "Choose from the listed interests." }))
  .max(MAX_INTERESTS, `Pick up to ${MAX_INTERESTS} interests.`)
  .transform((values) => [...new Set(values)]);

export const profileUpdateSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  bio: bioSchema,
  location: locationSchema,
  website: websiteSchema,
  socialLinks: socialLinksSchema,
  interests: interestsSchema,
});

export type ProfileUpdateInput = z.input<typeof profileUpdateSchema>;
export type ProfileUpdate = z.output<typeof profileUpdateSchema>;

export const profileImageKinds = ["avatar", "cover"] as const;
export type ProfileImageKind = (typeof profileImageKinds)[number];

/** Storage paths are always `<user id>/<kind>-<timestamp>.<ext>`. */
export function isOwnImagePath(path: string, userId: string, kind: ProfileImageKind) {
  const pattern = new RegExp(`^${userId}/${kind}-\\d{10,16}\\.(webp|jpg|png)$`);
  return pattern.test(path);
}
