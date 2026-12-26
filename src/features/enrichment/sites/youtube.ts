import { objectAfter } from "../html";

/**
 * What a YouTube video's public page says about it: the whole description, how
 * long it is and what its maker filed it under. Pure reading, no requests.
 */

export interface WatchPage {
  title: string | null;
  author: string | null;
  description: string | null;
  seconds: number | null;
  topics: string[];
  publishedAt: string | null;
  /** The widest picture the page offers. */
  imageUrl: string | null;
  captions: boolean;
  /** Only whoever has its link can find it. */
  unlisted: boolean;
}

type Obj = Record<string, unknown>;
const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((inner, key) => (inner as Obj | null | undefined)?.[key], value);
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

export function readWatchPage(html: string): WatchPage | null {
  const player = objectAfter(html, "ytInitialPlayerResponse =");
  const video = at(player, "videoDetails") as Obj | undefined;
  if (!video || !text(video.videoId)) return null;
  const about = at(player, "microformat", "playerMicroformatRenderer") as Obj | undefined;
  const pictures = (at(about, "thumbnail", "thumbnails") ??
    at(video, "thumbnail", "thumbnails")) as { url?: string; width?: number }[] | undefined;
  const widest = [...(pictures ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
  const seconds = Number(video.lengthSeconds);
  const tracks = at(player, "captions", "playerCaptionsTracklistRenderer", "captionTracks");
  return {
    title: text(video.title),
    author: text(video.author),
    description: text(video.shortDescription),
    seconds: Number.isInteger(seconds) && seconds > 0 ? seconds : null,
    topics: Array.isArray(video.keywords)
      ? video.keywords.filter((word): word is string => typeof word === "string")
      : [],
    publishedAt: text(about?.publishDate) ?? text(about?.uploadDate),
    imageUrl: text(widest?.url),
    captions: Array.isArray(tracks) && tracks.length > 0,
    unlisted: about?.isUnlisted === true,
  };
}

/**
 * What a description says about the video, without what usually comes after:
 * links, chapters, sponsors and hashtags.
 */
export function leadOf(description: string, max = 600) {
  const lead: string[] = [];
  let length = 0;
  for (const line of description.split("\n")) {
    const words = line.trim();
    if (/^\W{0,4}(\d{1,2}:)?\d{1,3}:[0-5]\d\b/.test(words)) break;
    if (
      /https?:\/\/|www\.|\S+@\S+\.\S+/i.test(words) ||
      /^(\s*[#@][\p{L}\d_]+)+\s*$/u.test(words)
    ) {
      if (length > 80) break;
      continue;
    }
    if (/^[^\p{L}]*$/u.test(words)) {
      if (lead.length && lead.at(-1) !== "") lead.push("");
      continue;
    }
    if (length + words.length > max) {
      const room = words.slice(0, max - length);
      const end = Math.max(...[". ", "! ", "? "].map((mark) => room.lastIndexOf(mark)));
      if (end > 40) lead.push(room.slice(0, end + 1));
      else if (!length) lead.push(`${room.slice(0, room.lastIndexOf(" ")).trimEnd()}…`);
      break;
    }
    lead.push(words);
    length += words.length;
  }
  return lead.join("\n").trim() || null;
}
