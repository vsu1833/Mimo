"use client";

import { useSyncExternalStore } from "react";
import { formatDate, formatFullDate } from "@/lib/format";
import { localDay } from "@/lib/local-day";

const never = () => () => {};

/**
 * The day something happened, as the calendar where the person is has it. The
 * server doesn't know where that is: until the page has loaded it's the day in
 * UTC, which is another one only for the hours around midnight.
 *
 * For moments. A date someone wrote down, like a film's release, is the same
 * everywhere: that's `formatFullDate`.
 */
export function Day({ at, short = false }: { at: string; short?: boolean }) {
  const day = useSyncExternalStore(
    never,
    () => localDay(at, short),
    () => (short ? formatDate(at) : formatFullDate(at)),
  );
  return <time dateTime={at}>{day}</time>;
}
