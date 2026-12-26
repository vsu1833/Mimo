import { z } from "zod";
import { REVIEW_MAX } from "@/features/reviews/schema";
import { RATING_MAX } from "@/lib/rating";

const emptyToNull = (value: string | null) => (value && value.length ? value : null);

/** Strips control characters except line breaks and tabs. */
const clean = (value: string) =>
  value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");

/**
 * What the owner approves for a post. Values of details, the link and the
 * image are taken from the saved item on the server; the browser only says
 * which of them to share. The caption and the rating are the owner's review:
 * for something in their library they're written there (see `publishItem`).
 */
export const publishInputSchema = z
  .object({
    title: z
      .string()
      .transform(clean)
      .pipe(
        z
          .string()
          .trim()
          .min(1, "Give it a title.")
          .max(300, "Keep the title under 300 characters."),
      ),
    caption: z
      .string()
      .transform(clean)
      .pipe(z.string().trim().max(REVIEW_MAX, "Keep it under 5,000 characters."))
      .nullable()
      .transform(emptyToNull),
    description: z
      .string()
      .transform(clean)
      .pipe(z.string().trim().max(5000, "Keep the description under 5,000 characters."))
      .nullable()
      .transform(emptyToNull),
    rating: z.number().int().min(1).max(RATING_MAX).nullable(),
    /** Whether others see the rating. */
    showRating: z.boolean(),
    /** Whether others see how far they are with it ("Watched"). */
    showExperience: z.boolean(),
    includeLink: z.boolean(),
    details: z.array(z.string().regex(/^[a-z_]{1,40}$/)).max(30),
    cover: z.enum(["keep", "item", "none"]),
  })
  .strict();

export type PublishInput = z.input<typeof publishInputSchema>;
export type PublishValues = z.output<typeof publishInputSchema>;

export const publicationIdSchema = z.uuid();
