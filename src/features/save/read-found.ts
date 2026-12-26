import { readDetails } from "@/features/lookup/browser";
import type { FoundDetails, LookupType } from "@/features/lookup/types";
import type { Suggestion } from "./types";

/** A film, show, book, game or recipe that was found by its name. */
export type Found = Extract<Suggestion, { type: LookupType }>;

/** Reads being made or done, so going back and forth asks only once. */
const reads = new Map<string, Promise<FoundDetails | null>>();
const KEPT = 50;
const TIMEOUT_MS = 20_000;

/** Everything its source says about something that was found. */
export function readFound({ key, type, found }: Found) {
  let read = reads.get(key);
  if (!read) {
    read = readDetails(type, found.ref, AbortSignal.timeout(TIMEOUT_MS)).then(
      // It keeps the name it was chosen by: a book has one in every language.
      (details) => details && { ...details, title: found.title },
    );
    read.catch(() => reads.delete(key));
    reads.set(key, read);
    if (reads.size > KEPT) reads.delete(reads.keys().next().value!);
  }
  return read;
}
