/**
 * Opaque "load more" positions: a row's timestamp and id. Paging by position
 * (rather than by offset) never repeats or skips rows when new ones arrive.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

export function encodeCursor(at: string, id: string) {
  return `${at}|${id}`;
}

/**
 * Reads a cursor, or null if it isn't one. The timestamp is kept exactly as
 * the database sent it: it has microseconds, which a Date would drop (and the
 * next page would repeat a row). The strict format also keeps it safe to put
 * in a query filter.
 */
export function parseCursor(value: unknown): { at: string; id: string } | null {
  if (typeof value !== "string" || value.length > 100) return null;
  const [at, id, ...rest] = value.split("|");
  if (rest.length || !at || !id || !UUID.test(id) || !TIMESTAMP.test(at)) return null;
  return { at, id };
}

/** A timestamp as the database sent it, or null. */
export function parseTimestamp(value: unknown): string | null {
  return typeof value === "string" && TIMESTAMP.test(value) ? value : null;
}
