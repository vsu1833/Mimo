import { formatMinutes } from "@/lib/format";

/**
 * What a save is about, in parts, for its own page. Two kinds are kept apart:
 * what the page itself offers (its chapters, headings, a project's own list of
 * features), and what a model made of it. Nothing here is shown in lists.
 */

/** A chapter of a video or a section of a page. */
export interface Part {
  title: string;
  /** Seconds from the start, in a video. */
  at?: number;
  /** Where on the page it is, for a link that leads right there. */
  anchor?: string;
}

/** Taken from the page as it is. */
export interface PageNotes {
  parts: Part[];
  /** The page these parts are on, where that isn't the one that was saved. */
  address?: string;
  /** What a project says it can do. */
  features: string[];
}

/**
 * What a model had in front of it. A video's description isn't the video, and
 * whoever reads the notes should know which of them they're based on.
 */
export const BASES = [
  "article",
  "post",
  "readme",
  "document",
  "abstract",
  "image",
  "video",
  "transcript",
  "description",
  "preview",
] as const;
export type Basis = (typeof BASES)[number];

/** What a model made of it, beyond the short version every save can have. */
export interface AiNotes {
  basis: Basis;
  /** Only the first part of it was read. */
  partial: boolean;
  /** The whole of it, part by part. */
  sections: { title: string; text: string; at?: number }[];
  concepts: { name: string; meaning: string }[];
  /** Facts and figures to look up later. */
  remember: string[];
  /** What it teaches, or what a project can do. */
  offers: string[];
  builtWith: string[];
}

export interface ItemNotes {
  page: PageNotes | null;
  ai: AiNotes | null;
}

export const NO_NOTES: ItemNotes = { page: null, ai: null };

const object = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const texts = (value: unknown) => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
const rows = (value: unknown) =>
  Array.isArray(value) ? value.map(object).filter((row) => row !== null) : [];
const moment = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 ? { at: value } : {};

/** Reads notes as they're stored, whatever version wrote them. */
export function readNotes(stored: { page: unknown; ai: unknown } | null | undefined): ItemNotes {
  const page = object(stored?.page);
  const ai = object(stored?.ai);
  const basis = BASES.find((one) => one === ai?.basis);
  const address = text(page?.address);
  return {
    page: page
      ? {
          parts: rows(page.parts).flatMap((row) => {
            const title = text(row.title);
            const anchor = text(row.anchor);
            return title ? [{ title, ...moment(row.at), ...(anchor && { anchor }) }] : [];
          }),
          features: texts(page.features),
          ...(address.startsWith("https://") && { address }),
        }
      : null,
    ai:
      ai && basis
        ? {
            basis,
            partial: ai.partial === true,
            sections: rows(ai.sections).flatMap((row) => {
              const [title, body] = [text(row.title), text(row.text)];
              return title && body ? [{ title, text: body, ...moment(row.at) }] : [];
            }),
            concepts: rows(ai.concepts).flatMap((row) => {
              const [name, meaning] = [text(row.name), text(row.meaning)];
              return name && meaning ? [{ name, meaning }] : [];
            }),
            remember: texts(ai.remember),
            offers: texts(ai.offers),
            builtWith: texts(ai.builtWith),
          }
        : null,
  };
}

/** Whether there's anything on the page side worth a place of its own. */
export const hasPageNotes = (page: PageNotes | null): page is PageNotes =>
  Boolean(page && (page.parts.length || page.features.length));

/** "1:02:05" → 3725, or null when it isn't a moment. */
export function secondsOf(value: string) {
  const match = value.trim().match(/^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/);
  if (!match) return null;
  const [, h, m, s] = match;
  return Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s);
}

/** 3725 → "1 hr 2 min", 45 → "45 sec". */
export const lengthInWords = (seconds: number) =>
  seconds < 60 ? `${seconds} sec` : formatMinutes(Math.round(seconds / 60));

const STAMP = String.raw`(?:\d{1,2}:)?\d{1,3}:[0-5]\d`;
/** "0:00 Intro", "(1:02:05) - The end", "00:00 – 01:30 Intro". */
const STAMP_FIRST = new RegExp(String.raw`^[^\p{L}\d]{0,4}(${STAMP})(?!\d)(.*)$`, "u");
const SECOND_STAMP = new RegExp(String.raw`^[^\p{L}\d]*${STAMP}(?!\d)`, "u");
/** "Intro - 0:00" */
const STAMP_LAST = new RegExp(String.raw`^(.*\p{L}.*?)[^\p{L}\d]+(${STAMP})[^\p{L}\d]*$`, "u");
const PARTS_MAX = 60;

/** The chapters a video's description lists: at least three moments, in order. */
export function chaptersIn(description: string): Part[] {
  const parts: Part[] = [];
  for (const line of description.split("\n")) {
    const first = line.match(STAMP_FIRST);
    const last = first ? null : line.match(STAMP_LAST);
    const stamp = first?.[1] ?? last?.[2];
    if (!stamp) continue;
    const at = secondsOf(stamp);
    const title = (first ? first[2].replace(SECOND_STAMP, "") : last![1])
      .replace(/https?:\/\/\S+/g, "")
      .replace(/^[\s\-–—:|.,)\]•*]+|[\s\-–—:|(\[•*]+$/g, "")
      .replace(/\s+/g, " ")
      .slice(0, 120);
    const before = parts.at(-1)?.at ?? -1;
    if (at === null || at <= before || !/\p{L}/u.test(title)) continue;
    parts.push({ title, at });
  }
  return parts.length >= 3 ? parts.slice(0, PARTS_MAX) : [];
}
