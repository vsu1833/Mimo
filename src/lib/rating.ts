/** Ratings are whole numbers from 1 to this. */
export const RATING_MAX = 10;

export function isRating(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= RATING_MAX;
}

/** "Rated 9 out of 10", for people who hear it instead of seeing it. */
export const ratingInWords = (value: number) => `Rated ${value} out of ${RATING_MAX}`;
