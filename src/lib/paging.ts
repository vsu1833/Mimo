/**
 * Lists that are read by position can lose an entry between two pages: when
 * something above is taken down, everything moves up, and whatever was next
 * is stepped over. Each later page therefore starts a little before the end
 * of the last one; readers leave out what they already show.
 */
export const PAGE_OVERLAP = 6;

/** Where to really start reading a page that was asked for at `offset`. */
export function pageStart(offset: number) {
  return Math.max(0, offset - PAGE_OVERLAP);
}
