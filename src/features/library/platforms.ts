import type { LibraryItem } from "./types";

/**
 * Where a save comes from, for the Source filter and smart collection rules.
 * Mirrors the generated `items.source_platform` column (Stage 7 migration).
 */
export const SOURCE_PLATFORMS = [
  "youtube",
  "tiktok",
  "instagram",
  "x",
  "reddit",
  "pinterest",
  "facebook",
  "threads",
  "vimeo",
  "github",
  "web",
  "upload",
  "note",
] as const;

export type SourcePlatformId = (typeof SOURCE_PLATFORMS)[number];

export const sourcePlatformLabels: Record<SourcePlatformId, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  x: "X",
  reddit: "Reddit",
  pinterest: "Pinterest",
  facebook: "Facebook",
  threads: "Threads",
  vimeo: "Vimeo",
  github: "GitHub",
  web: "Websites",
  upload: "Your uploads",
  note: "Notes & quotes",
};

export function isSourcePlatform(value: unknown): value is SourcePlatformId {
  return typeof value === "string" && (SOURCE_PLATFORMS as readonly string[]).includes(value);
}

const HOST_RULES: [RegExp, SourcePlatformId][] = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(x\.com|twitter\.com)$/, "x"],
  [/(^|\.)(reddit\.com|redd\.it)$/, "reddit"],
  [/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/, "pinterest"],
  [/(^|\.)(facebook\.com|fb\.watch)$/, "facebook"],
  [/(^|\.)threads\.(net|com)$/, "threads"],
  [/(^|\.)vimeo\.com$/, "vimeo"],
  [/(^|\.)github\.com$/, "github"],
];

/** Client-side mirror of `items.source_platform`. */
export function sourcePlatformOf(item: LibraryItem): SourcePlatformId {
  if (item.type === "note" || item.type === "quote") return "note";
  const url = item.canonicalUrl ?? item.originalUrl;
  if (!url) return "upload";
  const host = url
    .toLowerCase()
    .match(/^https?:\/\/([^/:?#]+)/)?.[1]
    ?.replace(/^www\./, "");
  if (!host) return "web";
  return HOST_RULES.find(([pattern]) => pattern.test(host))?.[1] ?? "web";
}
