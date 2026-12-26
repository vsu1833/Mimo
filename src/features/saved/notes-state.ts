import type { AiNotes, Basis } from "@/features/enrichment/notes";
import { itemInsights, readingOf } from "@/features/library/details";
import { originalFile, type LibraryItem } from "@/features/library/types";

/** What the service set up here can do; decided on the server. */
export interface AiSetup {
  on: boolean;
  /** It may be given what's somebody's own: files, words they add, pages shared by a link. */
  seesOwn: boolean;
}

/**
 * Where a save is on its way to notes made by AI, and if there are none, why.
 * Whoever opens it should never have to guess.
 */
export type NotesState =
  /** Nothing to make any of: someone's own note, or something without a link or file. */
  | "none"
  | "reading"
  /** Its page has been read; the notes take a little longer. */
  | "making"
  | "made"
  /** No AI service is set up. */
  | "off"
  /** It was read before there was one. */
  | "possible"
  | "opted_out"
  | "kept_private"
  /** The service takes no more today. They're made later without anyone asking. */
  | "waiting"
  /** Too many are asking the service right now. That's usually over in minutes. */
  | "busy"
  | "too_little"
  | "failed";

export function notesState(item: LibraryItem, notes: AiNotes | null, ai: AiSetup): NotesState {
  if (item.type === "note" || item.type === "quote") return "none";
  if (notes || itemInsights(item).summarySource === "ai") return "made";
  if (!item.canonicalUrl && !item.originalUrl && !originalFile(item)) return "none";
  const { status } = item.enrichment;
  const { ai: came } = readingOf(item);
  if (status === "processing" && came === "making") return "making";
  if (status === "pending" || status === "processing") return "reading";
  if (!ai.on) return "off";
  switch (came) {
    case "site_opted_out":
      return "opted_out";
    case "kept_private":
      return ai.seesOwn ? "possible" : "kept_private";
    case "waiting":
      return "waiting";
    case "busy":
      return "busy";
    case "too_little":
      return "too_little";
    case "failed":
      return "failed";
    default:
      return "possible";
  }
}

/** Why the service in use isn't given this save. */
export function keptPrivate(item: LibraryItem) {
  return originalFile(item)
    ? "The AI service in use may keep what it's sent, so your own files aren't given to it."
    : "This page isn't meant for everyone to find. The AI service in use may keep what it's sent, so this page isn't given to it.";
}

/** What to say where no AI service is set up, about a save whose text could be read or not. */
export function withoutAi(item: LibraryItem, hasText: boolean) {
  if (!hasText && originalFile(item)?.kind === "document") {
    return "No words could be read in this document. If it's a scan, that takes AI, which isn't turned on here yet.";
  }
  return item.canonicalUrl || item.originalUrl
    ? "AI notes aren't turned on here yet, so this page only shows what the source itself says."
    : "AI notes aren't turned on here yet.";
}

const MADE_FROM: Record<Basis, string> = {
  article: "the text of the page",
  post: "the text of the post",
  readme: "the project's README",
  document: "the document",
  abstract: "the paper's abstract, not the whole paper",
  image: "the picture",
  video: "the video itself",
  transcript: "the transcript you added",
  description: "what its maker wrote about the video, not the video itself",
  preview: "only the short preview its page gives",
};

/** What notes were made from, said plainly: a description isn't the video. */
export function madeFrom(notes: AiNotes | null) {
  const from = notes ? ` from ${MADE_FROM[notes.basis]}` : "";
  const part = notes?.partial
    ? notes.basis === "video"
      ? " Only the first part of it was watched."
      : " It's long, and only the first part was read."
    : "";
  return `Made by AI${from}.${part} It can get things wrong, and the original is always one click away.`;
}
