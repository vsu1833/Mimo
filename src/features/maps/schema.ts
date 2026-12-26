import { z } from "zod";
import { line, text } from "@/features/guides/schema";
import { MAP_CATEGORIES } from "./categories";

/** Limits, matching the database's. */
export const MAP_TITLE_MAX = 120;
export const MAP_DESCRIPTION_MAX = 2000;
export const MAP_DESTINATION_MAX = 80;
export const MAP_GROUPS_MAX = 30;
export const MAP_GROUP_DESCRIPTION_MAX = 500;
export const MAP_PLACES_MAX = 200;
export const MAP_NOTE_MAX = 1000;

const info = {
  title: line(
    MAP_TITLE_MAX,
    "Give your map a title.",
    `Keep the title under ${MAP_TITLE_MAX} characters.`,
  ),
  description: text(
    MAP_DESCRIPTION_MAX,
    `Keep the description under ${MAP_DESCRIPTION_MAX.toLocaleString("en-US")} characters.`,
  ),
  category: z.enum(MAP_CATEGORIES, "Choose a category."),
  destination: text(
    MAP_DESTINATION_MAX,
    `Keep the destination under ${MAP_DESTINATION_MAX} characters.`,
  ),
};

export const mapIdSchema = z.uuid();
export { guideSlugSchema as mapSlugSchema } from "@/features/guides/schema";

export const newMapSchema = z.object(info).strict();

/** Locations aren't part of a map, so there's no way to send one here. */
export const saveMapSchema = z
  .object({
    ...info,
    revision: z.number().int().min(1),
    sections: z
      .array(
        z
          .object({
            id: z.uuid(),
            title: line(
              MAP_TITLE_MAX,
              "Every group needs a name.",
              `Keep group names under ${MAP_TITLE_MAX} characters.`,
            ),
            description: text(
              MAP_GROUP_DESCRIPTION_MAX,
              `Keep group descriptions under ${MAP_GROUP_DESCRIPTION_MAX} characters.`,
            ),
          })
          .strict(),
      )
      .max(MAP_GROUPS_MAX, `A map can have up to ${MAP_GROUPS_MAX} groups.`),
    entries: z
      .array(
        z
          .object({
            id: z.uuid(),
            publicationId: z.uuid().nullable(),
            sectionId: z.uuid().nullable(),
            note: text(
              MAP_NOTE_MAX,
              `Keep notes under ${MAP_NOTE_MAX.toLocaleString("en-US")} characters.`,
            ),
          })
          .strict(),
      )
      .max(MAP_PLACES_MAX, `A map can hold up to ${MAP_PLACES_MAX} places.`),
  })
  .strict()
  .refine(
    ({ sections, entries }) => {
      const ids = new Set(sections.map((section) => section.id));
      return entries.every((entry) => !entry.sectionId || ids.has(entry.sectionId));
    },
    { message: "One of the places is in a group that no longer exists." },
  );

export type NewMapInput = z.input<typeof newMapSchema>;
export type SaveMapInput = z.input<typeof saveMapSchema>;
