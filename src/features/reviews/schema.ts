import { z } from "zod";
import { ITEM_STATUSES } from "@/features/library/item-types";
import { cleanText } from "@/features/library/schema";
import { completedOnSchema, ratingSchema } from "@/features/library/tracker-schema";

/**
 * A review is what someone thinks of something in their library, in their own
 * words. It's theirs alone until they share it with Community; the post then
 * shows this same text, so it's only ever written once.
 */

export const REVIEW_MAX = 5000;

export const reviewSchema = z
  .string()
  .transform((value) => cleanText(value).trim())
  .pipe(
    z
      .string()
      .max(REVIEW_MAX, `A review can be up to ${REVIEW_MAX.toLocaleString("en-US")} characters.`),
  )
  .transform((value) => value || null);

export const saveReviewSchema = z.object({ review: reviewSchema, share: z.boolean() }).strict();

export type SaveReviewInput = z.input<typeof saveReviewSchema>;

/**
 * What someone says about something while adding it to their library: how far
 * they are with it, what they give it, what they think, and whether others may
 * read that.
 */
export const takeSchema = z
  .object({
    status: z.enum(ITEM_STATUSES),
    completedOn: completedOnSchema,
    rating: ratingSchema,
    review: reviewSchema,
    share: z.boolean(),
  })
  .strict();

export type Take = z.input<typeof takeSchema>;
export type TakeValues = z.output<typeof takeSchema>;

/** Something added without a word: it's only on the list. */
export const NO_TAKE: Take = {
  status: "saved",
  completedOn: null,
  rating: null,
  review: "",
  share: false,
};

/** Someone who came to share what they think of something they've been through. */
export const reviewTake = (today: string): Take => ({
  ...NO_TAKE,
  status: "completed",
  completedOn: today,
  share: true,
});

/**
 * What of it counts. Nobody rates or reviews what they still want to see, so
 * whatever was filled in before going back to that is left out, and is
 * certainly not shared.
 */
export function settledTake(take: Take): Take {
  if (take.status === "saved") return NO_TAKE;
  return take.status === "completed" ? take : { ...take, completedOn: null };
}
