/** Who sees a collection: everyone, or only the person whose it is. */
export const VISIBILITIES = ["public", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** Anything unexpected is treated as private. */
export function toVisibility(value: unknown): Visibility {
  return value === "public" ? "public" : "private";
}
