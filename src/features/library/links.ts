import type { ItemType } from "./item-types";

/**
 * Link handling for Save Anything: validation, safe normalization (used to
 * spot duplicates) and recognizing well-known platforms. Pure, so the browser
 * can preview exactly what the server will store. Nothing here fetches the page.
 */

export const URL_MAX = 2048;

export type LinkResult = { ok: true; url: string } | { ok: false; error: string };

/**
 * Reads what the user pasted as an http(s) URL. A bare domain such as
 * "example.com/page" gets https:// added; any other scheme is rejected.
 */
export function parseLink(input: string): LinkResult {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Paste a link to save." };
  if (/\s/.test(raw)) return { ok: false, error: "A link can't contain spaces." };
  if (raw.length > URL_MAX) return { ok: false, error: "That link is too long." };

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  // "example.com:8080/x" looks like it has a scheme; treat host:port as a bare domain.
  const looksLikeHostPort = /^[^/:]+\.[^/:]+:\d+/.test(raw);
  const candidate = hasScheme && !looksLikeHostPort ? raw : `https://${raw.replace(/^\/\//, "")}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { ok: false, error: "That doesn't look like a valid link." };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, error: "Only web links starting with http:// or https:// can be saved." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "Links with a username or password can't be saved." };
  }
  const host = url.hostname;
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[");
  if (!isIp && (!host.includes(".") || host.endsWith("."))) {
    return { ok: false, error: "That doesn't look like a website address." };
  }
  if (candidate.length > URL_MAX) return { ok: false, error: "That link is too long." };
  return { ok: true, url: candidate };
}

/** Query parameters that only track where a click came from. */
const TRACKING_PARAMS = [
  /^utm_/,
  /^fbclid$/,
  /^gclid$/,
  /^dclid$/,
  /^gbraid$/,
  /^wbraid$/,
  /^msclkid$/,
  /^mc_cid$/,
  /^mc_eid$/,
  /^igsh(id)?$/,
  /^_hsenc$/,
  /^_hsmi$/,
  /^mkt_tok$/,
  /^yclid$/,
];

/** Extra share-only parameters per site (`t` is a timestamp on YouTube, so it's kept there). */
const SITE_SHARE_PARAMS: Record<string, string[]> = {
  "www.youtube.com": ["si", "feature", "pp"],
  "x.com": ["s", "t", "ref_src", "ref_url"],
  "www.instagram.com": ["img_index", "utm_source"],
  "www.tiktok.com": ["is_from_webapp", "sender_device", "_r", "_t", "web_id"],
  "www.reddit.com": ["share_id", "rdt"],
  "www.threads.net": ["xmt", "slof"],
  "github.com": ["tab"],
};

const HOST_ALIASES: [RegExp, string][] = [
  [/^(m\.|mobile\.|music\.)?youtube\.com$/, "www.youtube.com"],
  [/^(mobile\.)?(twitter|x)\.com$/, "x.com"],
  [/^www\.(twitter|x)\.com$/, "x.com"],
  [/^(m\.)?instagram\.com$/, "www.instagram.com"],
  [/^(m\.|vm\.)?tiktok\.com$/, "www.tiktok.com"],
  [/^(old\.|new\.|m\.|np\.)?reddit\.com$/, "www.reddit.com"],
  [/^(m\.|web\.)?facebook\.com$/, "www.facebook.com"],
  [/^threads\.(net|com)$/, "www.threads.net"],
  [/^www\.threads\.com$/, "www.threads.net"],
  [/^www\.github\.com$/, "github.com"],
];

/**
 * A normalized form of a link, used to recognize "the same thing" saved twice.
 * Only changes that can't alter what the link points to: lower-case host,
 * known host aliases, no fragment, no tracking parameters, no trailing slash.
 */
export function canonicalizeUrl(input: string): string {
  const url = new URL(input);
  url.hash = "";

  let host = url.hostname.toLowerCase();
  for (const [pattern, alias] of HOST_ALIASES) {
    if (pattern.test(host)) {
      host = alias;
      break;
    }
  }
  url.hostname = host;

  // youtu.be/<id> → youtube.com/watch?v=<id>
  if (host === "youtu.be") {
    const id = url.pathname.slice(1).split("/")[0];
    if (id) {
      const start = url.searchParams.get("t");
      const next = new URL("https://www.youtube.com/watch");
      next.searchParams.set("v", id);
      if (start) next.searchParams.set("t", start);
      return next.toString();
    }
  }

  const drop = SITE_SHARE_PARAMS[host] ?? [];
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.some((pattern) => pattern.test(key)) || drop.includes(key)) {
      url.searchParams.delete(key);
    }
  }

  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.replace(/\/+$/, "");
  }
  return url.toString();
}

export interface LinkInfo {
  /** Display name of the site, e.g. "YouTube" or "nytimes.com". */
  source: string;
  /** Known platform id, or null for an ordinary website. */
  platform:
    | "instagram"
    | "tiktok"
    | "youtube"
    | "reddit"
    | "x"
    | "pinterest"
    | "facebook"
    | "threads"
    | "github"
    | null;
  /** A sensible type; the user can change it before saving. */
  suggestedType: ItemType;
  /** A readable title until metadata extraction arrives. */
  suggestedTitle: string;
}

function segments(url: URL) {
  return url.pathname.split("/").filter(Boolean).map(decodeSafe);
}

/** A part of an address as it reads; one that was written wrong stays as it is. */
export function decodeSafe(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** "how-to-bake_bread.html" → "How to bake bread" */
export function humanizeSlug(slug: string) {
  const words = slug
    .replace(/\.(html?|php|aspx?)$/i, "")
    .replace(/[-_+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!words || /^\d+$/.test(words) || /^[a-z0-9]{16,}$/i.test(words)) return "";
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function bareHost(url: URL) {
  return url.hostname.replace(/^www\./, "");
}

/** Recognizes the site behind a (canonical) link and suggests a type and title. */
export function describeLink(canonicalUrl: string): LinkInfo {
  const url = new URL(canonicalUrl);
  const host = url.hostname;
  const parts = segments(url);
  const handle = parts[0]?.startsWith("@") ? parts[0] : null;

  if (host === "www.youtube.com") {
    const short = parts[0] === "shorts";
    return {
      source: "YouTube",
      platform: "youtube",
      suggestedType: "video",
      suggestedTitle: short ? "YouTube Short" : handle ? `${handle} on YouTube` : "YouTube video",
    };
  }
  if (host === "www.instagram.com") {
    const reel = parts.includes("reel") || parts.includes("reels");
    const profile = parts.length === 1 && !["p", "reel", "reels"].includes(parts[0]);
    return {
      source: "Instagram",
      platform: "instagram",
      suggestedType: "social_post",
      suggestedTitle: reel
        ? "Instagram Reel"
        : profile
          ? `@${parts[0]} on Instagram`
          : "Instagram post",
    };
  }
  if (host === "www.tiktok.com") {
    return {
      source: "TikTok",
      platform: "tiktok",
      suggestedType: "video",
      suggestedTitle: handle ? `TikTok video by ${handle}` : "TikTok video",
    };
  }
  if (host === "www.reddit.com") {
    const sub = parts[0] === "r" && parts[1] ? `r/${parts[1]}` : null;
    const isPost = parts[2] === "comments";
    const slug = isPost && parts[4] ? humanizeSlug(parts[4]) : "";
    return {
      source: "Reddit",
      platform: "reddit",
      suggestedType: "social_post",
      suggestedTitle:
        slug || (sub ? (isPost ? `Reddit post in ${sub}` : `${sub} on Reddit`) : "Reddit post"),
    };
  }
  if (host === "x.com") {
    const user = parts[0] && !["i", "home", "search"].includes(parts[0]) ? `@${parts[0]}` : null;
    return {
      source: "X",
      platform: "x",
      suggestedType: "social_post",
      suggestedTitle: user ? `Post by ${user} on X` : "Post on X",
    };
  }
  if (/(^|\.)pinterest\.[a-z.]+$/.test(host) || host === "pin.it") {
    return {
      source: "Pinterest",
      platform: "pinterest",
      suggestedType: "social_post",
      suggestedTitle: "Pinterest pin",
    };
  }
  if (host === "www.facebook.com" || host === "fb.watch") {
    const video = parts.includes("videos") || parts.includes("reel") || host === "fb.watch";
    return {
      source: "Facebook",
      platform: "facebook",
      suggestedType: video ? "video" : "social_post",
      suggestedTitle: video ? "Facebook video" : "Facebook post",
    };
  }
  if (host === "www.threads.net") {
    return {
      source: "Threads",
      platform: "threads",
      suggestedType: "social_post",
      suggestedTitle: handle ? `Threads post by ${handle}` : "Threads post",
    };
  }
  if (host === "github.com") {
    return {
      source: "GitHub",
      platform: "github",
      suggestedType: "website",
      suggestedTitle: parts.slice(0, 2).join("/") || "GitHub",
    };
  }

  const last = parts.at(-1) ?? "";
  const extension = last.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  const suggestedType: ItemType =
    extension === "pdf"
      ? "pdf"
      : extension && ["jpg", "jpeg", "png", "webp", "gif", "avif"].includes(extension)
        ? "image"
        : parts.length === 0
          ? "website"
          : "article";
  const fromPath = parts.length ? humanizeSlug(last) : "";
  return {
    source: bareHost(url),
    platform: null,
    suggestedType,
    suggestedTitle: fromPath || bareHost(url),
  };
}

/** The id of the YouTube video an address leads to; null for a channel, a playlist or another site. */
export function youtubeId(address: string) {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  const [first, second] = url.pathname.split("/").filter(Boolean);
  if (!/(^|\.)youtube(-nocookie)?\.com$/.test(url.hostname)) return null;
  const id =
    first === "watch"
      ? url.searchParams.get("v")
      : ["shorts", "live", "embed", "v"].includes(first)
        ? second
        : null;
  return id && /^[\w-]{6,20}$/.test(id) ? id : null;
}
