import { z } from "zod";

/** Limits, matching the database's. */
export const GUIDE_TITLE_MAX = 120;
export const GUIDE_DESCRIPTION_MAX = 2000;
export const GUIDE_SECTIONS_MAX = 30;
export const GUIDE_SECTION_DESCRIPTION_MAX = 500;
export const GUIDE_ENTRIES_MAX = 200;
export const GUIDE_NOTE_MAX = 1000;

/** Plain text: line breaks normalised, control characters dropped. */
const clean = (value: string) =>
  value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim();

/** Characters as the database counts them (an emoji is one, not two). */
const length = (value: string) => [...value].length;

/** One line of required text. */
export const line = (max: number, empty: string, long: string) =>
  z
    .string()
    .max(max * 8, long)
    .transform((value) => clean(value).replace(/\s+/g, " "))
    .pipe(
      z
        .string()
        .min(1, empty)
        .refine((value) => length(value) <= max, long),
    );

/** Optional text, null when empty. */
export const text = (max: number, long: string) =>
  z
    .string()
    .max(max * 8, long)
    .transform(clean)
    .pipe(z.string().refine((value) => length(value) <= max, long))
    .nullable()
    .transform((value) => value || null);

const title = line(
  GUIDE_TITLE_MAX,
  "Give your collection a title.",
  `Keep the title under ${GUIDE_TITLE_MAX} characters.`,
);
const description = text(
  GUIDE_DESCRIPTION_MAX,
  `Keep the description under ${GUIDE_DESCRIPTION_MAX.toLocaleString("en-US")} characters.`,
);

export const guideIdSchema = z.uuid();
export const guideSlugSchema = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const saveGuideSchema = z
  .object({
    revision: z.number().int().min(1),
    title,
    description,
    sections: z
      .array(
        z
          .object({
            id: z.uuid(),
            title: line(
              GUIDE_TITLE_MAX,
              "Every section needs a title.",
              `Keep section titles under ${GUIDE_TITLE_MAX} characters.`,
            ),
            description: text(
              GUIDE_SECTION_DESCRIPTION_MAX,
              `Keep section descriptions under ${GUIDE_SECTION_DESCRIPTION_MAX} characters.`,
            ),
          })
          .strict(),
      )
      .max(GUIDE_SECTIONS_MAX, `A collection can have up to ${GUIDE_SECTIONS_MAX} sections.`),
    entries: z
      .array(
        z
          .object({
            id: z.uuid(),
            publicationId: z.uuid().nullable(),
            sectionId: z.uuid().nullable(),
            note: text(
              GUIDE_NOTE_MAX,
              `Keep notes under ${GUIDE_NOTE_MAX.toLocaleString("en-US")} characters.`,
            ),
          })
          .strict(),
      )
      .max(GUIDE_ENTRIES_MAX, `A collection can hold up to ${GUIDE_ENTRIES_MAX} picks.`),
  })
  .strict()
  .refine(
    ({ sections, entries }) => {
      const ids = new Set(sections.map((section) => section.id));
      return entries.every((entry) => !entry.sectionId || ids.has(entry.sectionId));
    },
    { message: "One of the picks is in a section that no longer exists." },
  );

export type SaveGuideInput = z.input<typeof saveGuideSchema>;

/** What the owner of a collection chose that others see in it. */
export const chooseShownSchema = z
  .object({
    collectionId: z.uuid(),
    /** The collection as the window knew it. */
    revision: z.number().int().min(1),
    /** Things in the collection, in its order. None is a choice too. */
    itemIds: z.array(z.uuid()),
    /** Entries that stay, although they aren't in its owner's own list. */
    entryIds: z.array(z.uuid()).max(GUIDE_ENTRIES_MAX),
  })
  .strict()
  .refine(({ itemIds, entryIds }) => itemIds.length + entryIds.length <= GUIDE_ENTRIES_MAX, {
    message: `Others can see up to ${GUIDE_ENTRIES_MAX} things in a collection. Leave some out.`,
  });

export type ChooseShownInput = z.input<typeof chooseShownSchema>;
