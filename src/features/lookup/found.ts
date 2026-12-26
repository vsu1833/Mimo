import { z } from "zod";
import { normalizeDetails } from "@/features/library/details";
import { cleanText, TITLE_MAX } from "@/features/library/schema";
import { LOOKUP_TYPES, type FoundDetails, type LookupType } from "./types";

/**
 * What the browser read about a result, checked before it's saved. Someone can
 * write anything into their own library anyway; what matters is that the link
 * and the picture really belong to the source they'll be credited to.
 */

export const lookupTypeSchema = z.enum(LOOKUP_TYPES);
/** A page, a show, or a book, which may be one edition of it. */
export const lookupRefSchema = z.string().regex(/^(\d{1,12}|OL\d{1,12}W(\/OL\d{1,12}M)?)$/);

/** What each source is called, and where its own pages are. */
const PAGES: Record<LookupType, { source: string; page: RegExp }> = {
  movie: { source: "Wikipedia", page: /^https:\/\/en\.wikipedia\.org\/wiki\/./ },
  tv_show: { source: "TVmaze", page: /^https:\/\/www\.tvmaze\.com\/shows\/\d+(\/|$)/ },
  book: { source: "Open Library", page: /^https:\/\/openlibrary\.org\/works\/OL\d+W(\/|$)/ },
  game: { source: "Wikipedia", page: /^https:\/\/en\.wikipedia\.org\/wiki\/./ },
  recipe: { source: "Wikibooks", page: /^https:\/\/en\.wikibooks\.org\/wiki\/Cookbook:./ },
};

const PICTURES =
  /^https:\/\/((upload|thumb)\.wikimedia\.org|covers\.openlibrary\.org|static\.tvmaze\.com)\//;

const line = (max: number) => z.string().max(max).transform(cleanText);

const foundSchema = z.object({
  title: line(1000).pipe(z.string().trim().min(1)),
  description: line(5000).nullable(),
  details: z.record(
    z.string().max(40),
    z.union([z.string().max(4000), z.array(z.string().max(4000)).max(200)]),
  ),
  imageUrl: z.string().max(2000).nullable(),
  url: z.url().max(2000),
});

/** The details if they can be trusted to be saved, or null to read them again here. */
export function checkFound(type: LookupType, input: unknown): FoundDetails | null {
  const parsed = foundSchema.safeParse(input);
  const { source, page } = PAGES[type];
  if (!parsed.success || !page.test(parsed.data.url)) return null;
  const { title, description, details, imageUrl, url } = parsed.data;
  return {
    title: title.replace(/\s+/g, " ").slice(0, TITLE_MAX),
    description: description?.trim() || null,
    details: normalizeDetails(type, details),
    imageUrl: imageUrl && PICTURES.test(imageUrl) ? imageUrl : null,
    url,
    source,
  };
}
