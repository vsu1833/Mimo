import { z } from "zod";
import type { About } from "./types";

/** After this long it's asked for again: films get trailers, and move from one service to another. */
const KEEP_DAYS = 30;

const link = z.url({ protocol: /^https$/ }).max(2000);
const words = z.string().trim().min(1).max(300);
/** Whatever in a list doesn't hold up is left out; the rest stays. */
const listOf = <T extends z.ZodType>(one: T, max: number) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((all) =>
      all
        .flatMap((value) => {
          const read = one.safeParse(value);
          return read.success ? [read.data] : [];
        })
        .slice(0, max),
    );
const place = z.object({ name: words, url: link });

const aboutSchema = z.object({
  released: z.iso.date().nullable().catch(null),
  minutes: z.int().positive().max(100_000).nullable().catch(null),
  network: words.nullable().catch(null),
  scores: listOf(z.object({ by: words, score: words }), 6),
  services: listOf(place, 24),
  trailers: listOf(z.object({ id: z.string().regex(/^[\w-]{11}$/), name: words }), 8),
  people: listOf(
    z.object({
      name: words,
      role: words.nullable().catch(null),
      photo: link.nullable().catch(null),
      url: link.nullable().catch(null),
    }),
    24,
  ),
  scene: z
    .object({ url: link, width: z.number().positive(), height: z.number().positive() })
    .nullable()
    .catch(null),
  links: listOf(place, 8),
  sources: listOf(place, 8),
});

const storedSchema = z.object({
  /** Which work it's about: what someone saved may be corrected to be another. */
  key: z.string(),
  at: z.iso.datetime({ offset: true }),
  about: aboutSchema,
});

/** What's kept with a save, and whether it's time to ask again. */
export interface KnownAbout {
  key: string;
  about: About;
  old: boolean;
}

/** Reads what was kept; null when it isn't there or can't be understood any more. */
export function readKnownAbout(value: unknown, now = Date.now()): KnownAbout | null {
  const read = storedSchema.safeParse(value);
  if (!read.success) return null;
  const { key, at, about } = read.data;
  return { key, about, old: now - Date.parse(at) > KEEP_DAYS * 24 * 60 * 60 * 1000 };
}

/** What a source said, checked the same way before it's shown or kept. */
export const checkAbout = (about: About): About => aboutSchema.parse(about);
