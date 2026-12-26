import { describeLink } from "@/features/library/links";

/**
 * Text someone adds to a save themselves, where a page doesn't show it to
 * anyone else: what's said in a video, the caption below a Reel, an article
 * they're signed in for.
 */
export type OwnTextKind = "transcript" | "post" | "article";

export const OWN_TEXT_MIN = 20;
export const OWN_TEXT_MAX = 100_000;

/** What there is to add, going by where a link leads. */
export function ownTextKind(url: string, type: string): OwnTextKind {
  const { platform } = describeLink(url);
  if (platform === "youtube") return "transcript";
  if (platform && platform !== "github") return "post";
  return type === "video" ? "transcript" : "article";
}
