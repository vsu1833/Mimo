import { isMediaType } from "@/features/library/tracker-schema";
import type { PublicRecommendation } from "@/features/publishing/types";

/** Posters and panoramas are cropped to these, so none of them takes over its row. */
const NARROWEST = 0.62;
const WIDEST = 1.8;

/**
 * How wide something on a Taste Board is for its height. Everything in a row
 * is as tall as the rest of it, so posters stay narrow and views stay wide.
 */
export function tasteRatio(rec: Pick<PublicRecommendation, "type" | "cover">) {
  if (rec.type === "quote") return 4 / 3;
  const cover = isMediaType(rec.type);
  if (!rec.cover) return cover ? 2 / 3 : 4 / 5;
  const { width, height } = rec.cover;
  if (!width || !height) return cover ? 2 / 3 : 4 / 3;
  return Math.min(WIDEST, Math.max(NARROWEST, width / height));
}
