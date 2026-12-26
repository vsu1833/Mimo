import { z } from "zod";
import { ITEM_STATUSES, ITEM_TYPES } from "./item-types";
import { parseLink } from "./links";

/**
 * Validation shared by the browser and the Server Actions. The database has
 * matching CHECK constraints, so invalid data is rejected at every layer.
 * User text is always rendered as text by React (never as HTML); on top of
 * that, invisible control characters are stripped before anything is stored.
 */

export const TITLE_MAX = 300;
export const TEXT_MAX = 20000;
export const NOTES_MAX = 5000;
export const ATTRIBUTION_MAX = 120;
export const SOURCE_TITLE_MAX = 200;
export const SUMMARY_MAX = 1000;
const QUICK_TITLE_MAX = 80;

/**
 * Removes control characters (keeping line breaks and tabs), zero-width and
 * bidi-override characters that can disguise text, and normalizes line endings.
 */
export function cleanText(value: string) {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g,
      "",
    );
}

/** Single-line text: also turns line breaks into spaces. */
function cleanLine(value: string) {
  return cleanText(value).replace(/\s*\n\s*/g, " ");
}

const text = (max: number, label: string) =>
  z
    .string()
    .transform(cleanText)
    .pipe(
      z
        .string()
        .trim()
        .max(max, `${label} can be up to ${max.toLocaleString("en-US")} characters.`),
    );

const optionalText = (max: number, label: string) =>
  text(max, label).transform((value) => value || null);

const optionalLine = (max: number, label: string) =>
  z
    .string()
    .transform(cleanLine)
    .pipe(
      z
        .string()
        .trim()
        .max(max, `${label} can be up to ${max.toLocaleString("en-US")} characters.`),
    )
    .transform((value) => value || null);

const titleSchema = z
  .string()
  .transform(cleanLine)
  .pipe(
    z
      .string()
      .trim()
      .min(1, "Add a title.")
      .max(TITLE_MAX, `Titles can be up to ${TITLE_MAX} characters.`),
  );

/** The person's own note on something they found by searching. */
export const foundNotesSchema = optionalText(NOTES_MAX, "Your note");

export const itemIdSchema = z.uuid({ message: "That item couldn't be found." });

export const quickNoteSchema = z.object({
  mode: z.enum(["note", "quote"]),
  text: text(TEXT_MAX, "Notes").pipe(z.string().min(1, "Write something first.")),
  attribution: optionalLine(ATTRIBUTION_MAX, "Attribution").optional(),
  /** Optional when saving from Save Anything; Quick Note derives it from the text. */
  title: optionalLine(TITLE_MAX, "Title").optional(),
  sourceTitle: optionalLine(SOURCE_TITLE_MAX, "Source").optional(),
  notes: optionalText(NOTES_MAX, "Your note").optional(),
});

export type QuickNoteInput = z.input<typeof quickNoteSchema>;

export const itemUpdateSchema = z.object({
  type: z.enum(ITEM_TYPES, { message: "Choose a type." }),
  title: titleSchema,
  description: optionalText(TEXT_MAX, "Text"),
  notes: optionalText(NOTES_MAX, "Your note"),
  status: z.enum(ITEM_STATUSES).default("saved"),
  attribution: optionalLine(ATTRIBUTION_MAX, "Attribution"),
  sourceTitle: optionalLine(SOURCE_TITLE_MAX, "Source"),
  summary: optionalText(SUMMARY_MAX, "Summary").optional(),
});

export type ItemUpdate = z.output<typeof itemUpdateSchema>;

export const linkSaveSchema = z.object({
  url: z.string().transform((value, ctx) => {
    const result = parseLink(value);
    if (!result.ok) {
      ctx.addIssue({ code: "custom", message: result.error });
      return z.NEVER;
    }
    return result.url;
  }),
  type: z.enum(ITEM_TYPES, { message: "Choose a type." }),
  title: titleSchema,
  description: optionalText(TEXT_MAX, "Description"),
  notes: optionalText(NOTES_MAX, "Your note"),
  /** The user confirmed they want a second copy of a link they already saved. */
  allowDuplicate: z.boolean().default(false),
  /** The user typed their own title / chose the type: automatic processing keeps them. */
  titleEdited: z.boolean().default(false),
  typeEdited: z.boolean().default(false),
});

/** Fields the person set themselves, which automatic processing must not change. */
export function lockedFieldsFor(input: {
  titleEdited: boolean;
  typeEdited: boolean;
  description: string | null;
}) {
  const locked: ("title" | "type" | "description")[] = [];
  if (input.titleEdited) locked.push("title");
  if (input.typeEdited) locked.push("type");
  if (input.description) locked.push("description");
  return locked;
}

export type LinkSaveInput = z.input<typeof linkSaveSchema>;

export const uploadSaveSchema = z.object({
  kind: z.enum(["image", "pdf"]),
  /** Folder the browser uploaded into: `<user id>/<uploadId>/`. */
  uploadId: z.uuid({ message: "The upload couldn't be found. Please try again." }),
  type: z.enum(ITEM_TYPES, { message: "Choose a type." }),
  title: titleSchema,
  description: optionalText(TEXT_MAX, "Description"),
  notes: optionalText(NOTES_MAX, "Your note"),
  fileName: z.string().max(500),
  width: z.int().positive().max(100_000).optional(),
  height: z.int().positive().max(100_000).optional(),
  titleEdited: z.boolean().default(false),
  typeEdited: z.boolean().default(false),
});

export type UploadSaveInput = z.input<typeof uploadSaveSchema>;

/**
 * A title for a quick note: its first line, cut at a word boundary. It's
 * always the start of the text, so cards can show the text without repeating it.
 */
export function deriveTitle(text: string) {
  const firstLine =
    text
      .split(/\r?\n/)
      .find((line) => line.trim())
      ?.trim() ?? "";
  if (firstLine.length <= QUICK_TITLE_MAX) return firstLine;
  const cut = firstLine.slice(0, QUICK_TITLE_MAX);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trimEnd();
}
