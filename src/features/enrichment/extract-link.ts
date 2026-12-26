import "server-only";
import { describeLink, youtubeId } from "@/features/library/links";
import type { ItemType } from "@/features/library/item-types";
import type { LinkInfoMeta } from "@/features/library/details";
import { readCookbookLink } from "@/features/lookup/lookup";
import { serverEnv } from "@/lib/server-env";
import { clean, decodeHtml, htmlToText, parsePage, readArticle } from "./html";
import { mediaHintFromOgType, mediaHintFromTitle } from "./media-hint";
import { asksNotToBeFound, sharedByLink } from "./net/listed";
import { aiOptOuts, robotsAllow, type AiVendor } from "./net/robots";
import {
  assertFetchableUrl,
  FetchError,
  safeFetch,
  safeFetchJson,
  type SafeResponse,
} from "./net/safe-fetch";
import { chaptersIn, lengthInWords, type PageNotes } from "./notes";
import { readPdf, type PdfInfo } from "./pdf";
import { readRepository, repositoryIn, repositoryPicture, type Repository } from "./sites/github";
import { paperFrom, paperPage, wholePaperPage, type Paper } from "./sites/paper";
import { leadOf, readWatchPage } from "./sites/youtube";
import { formatDuration, structuredFromJsonLd, type StructuredData } from "./structured";

/**
 * Reads what's publicly available about a saved link, using each platform's
 * official, unauthenticated API where one exists, and the page's own
 * OpenGraph, meta and JSON-LD data otherwise (only where robots.txt allows).
 * Nothing behind a login is accessed. What couldn't be read is reported in
 * `notes` rather than guessed.
 */

export interface LinkExtraction {
  title: string | null;
  description: string | null;
  siteName: string | null;
  author: string | null;
  publishedAt: string | null;
  faviconUrl: string | null;
  imageUrl: string | null;
  embedProvider: string | null;
  structured: StructuredData | null;
  text: string | null;
  textKind: "article" | "post" | "description" | "readme" | "pdf_text" | null;
  /** Its chapters or headings, and what a project can do. */
  page: PageNotes;
  /** What the page itself says it's about. */
  topics: string[];
  /** How long it takes to read, in minutes. */
  minutes: number | null;
  /** How long a video is. */
  seconds: number | null;
  repository: Omit<Repository, "readme" | "description" | "topics"> | null;
  paper: Paper | null;
  pdf: Omit<PdfInfo, "text"> | null;
  typeHint: ItemType | null;
  startSeconds: number | null;
  transcript: LinkInfoMeta["transcript"];
  /** Something useful was read. */
  found: boolean;
  /** Reading failed for a temporary reason (timeout, network, server error). */
  retryable: boolean;
  /** Plain-language notes on what couldn't be read. */
  notes: string[];
  /** Whose AI tools the site's robots.txt asks not to use this page. */
  aiOptOut: AiVendor[];
  /** It opens for whoever has the link, but isn't there for anyone to find. Null: it didn't say. */
  unlisted: boolean | null;
}

interface OEmbed {
  title?: string;
  author_name?: string;
  provider_name?: string;
  thumbnail_url?: string;
  html?: string;
}

const TITLE_MAX = 300;
const DESCRIPTION_MAX = 2000;
const PAGE_MAX = 3_000_000;
const PDF_MAX = 15 * 1024 * 1024;

function short(value: string | null | undefined, max: number) {
  if (!value) return null;
  const text = clean(htmlToText(value));
  return text ? text.slice(0, max) : null;
}

function httpUrl(value: string | null | undefined, base?: string) {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function isoDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** "90", "1m30s", "1h2m3s" → seconds. */
export function parseStartTime(value: string | null) {
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value);
  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!match || !match[0]) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}

function empty(): LinkExtraction {
  return {
    title: null,
    description: null,
    siteName: null,
    author: null,
    publishedAt: null,
    faviconUrl: null,
    imageUrl: null,
    embedProvider: null,
    structured: null,
    text: null,
    textKind: null,
    page: { parts: [], features: [] },
    topics: [],
    minutes: null,
    seconds: null,
    repository: null,
    paper: null,
    pdf: null,
    typeHint: null,
    startSeconds: null,
    transcript: null,
    found: false,
    retryable: false,
    notes: [],
    aiOptOut: [],
    unlisted: false,
  };
}

/** What something says it's about, as a short list without repeats. */
export function topicsFrom(words: (string | undefined)[], max = 10) {
  const seen = new Map<string, string>();
  for (const word of words) {
    const topic = clean(word ?? "").replace(/^#/, "");
    if (topic.length >= 2 && topic.length <= 40 && !seen.has(topic.toLowerCase())) {
      seen.set(topic.toLowerCase(), topic);
    }
  }
  return [...seen.values()].slice(0, max);
}

/** How a text begins, for a page that doesn't describe itself. */
export function beginningOf(text: string, max = 300) {
  const first = text
    .split(/\n{2,}/)
    .find((one) => one.length >= 80 && /[.!?。！？]["”')]?$/.test(one));
  if (!first || first.length <= max) return first ?? null;
  const room = first.slice(0, max);
  const end = Math.max(...[". ", "! ", "? "].map((mark) => room.lastIndexOf(mark)));
  return end > 60 ? room.slice(0, end + 1) : `${room.slice(0, room.lastIndexOf(" "))}…`;
}

/** Minutes it takes to read, also where words aren't set apart by spaces. */
export function minutesToRead(text: string) {
  const signs = text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0;
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
  return Math.max(1, Math.round(words / 230 + signs / 450));
}

async function oembed(endpoint: string, url: string, extra = "") {
  return safeFetchJson<OEmbed>(`${endpoint}?url=${encodeURIComponent(url)}&format=json${extra}`, {
    maxBytes: 300_000,
    timeoutMs: 6000,
  });
}

/**
 * "Lemon tart - Wikipedia" → title "Lemon tart", site "Wikipedia", but only
 * when the trailing part is the site's own name (its og:site_name or a word
 * from its domain), so real titles containing a dash are left alone.
 */
export function splitSiteFromTitle(title: string, url: string, siteName: string | null) {
  const match = title.match(/^(.{3,}?)\s+[-–—|·:]\s+([^-–—|·:]{2,60})$/);
  if (!match) return { title, siteName: null };
  const [, head, tail] = match;
  const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const host = new URL(url).hostname.replace(/^www\./, "");
  const hostWords = host.split(".").slice(0, -1).map(squash);
  const isSite =
    (siteName && tail.length >= 3 && squash(siteName).startsWith(squash(tail))) ||
    hostWords.some((word) => word.length >= 3 && squash(tail) === word);
  return isSite ? { title: head.trim(), siteName: tail.trim() } : { title, siteName: null };
}

/** Titles that came with the program a PDF was made in. */
const NOT_A_TITLE = /^(untitled|microsoft word|powerpoint|document ?\d*$|slide ?\d*$)|\.\w{2,5}$/i;

/** A PDF that a link leads to, all of it. Throws when it's too large. */
export async function readLinkedPdf(url: string) {
  const { body } = await safeFetch(url, {
    maxBytes: PDF_MAX,
    timeoutMs: 20_000,
    accept: "application/pdf",
  });
  return { bytes: body, ...(await readPdf(body)) };
}

/** The page about a paper isn't the paper, however much it says. */
const WHOLE_PAPER_MIN = 4000;

/** All of a paper as a web page, where there is one. Throws when it can't be reached. */
export async function readPaperPage(paper: string) {
  const address = wholePaperPage(paper);
  if (!address || !(await robotsAllow(address))) return null;
  const response = await safeFetch(address, { maxBytes: PAGE_MAX, allowTruncated: true });
  if (!response.contentType.includes("html")) return null;
  const html = decodeHtml(response.body, response.contentType);
  // What it refers to would crowd out what it says.
  const article = readArticle(
    html.replace(/<section\b[^>]*\bltx_bibliography\b[\s\S]*?<\/section>/i, " "),
  );
  return article && article.text.length >= WHOLE_PAPER_MIN ? { address, ...article } : null;
}

/** All of a paper as a PDF, from where its page says it is, if robots may go there. */
export async function readPaperPdf(url: string) {
  assertFetchableUrl(url);
  return (await robotsAllow(url)) ? readLinkedPdf(url) : null;
}

async function takePdf(response: SafeResponse, result: LinkExtraction) {
  result.typeHint ??= "pdf";
  const { title, author, pageCount, text } = response.truncated
    ? await readLinkedPdf(response.url)
    : await readPdf(response.body);
  result.pdf = { title, author, pageCount };
  if (title && !NOT_A_TITLE.test(title)) result.title ??= short(title, TITLE_MAX);
  result.author ??= short(author, 200);
  if (text) {
    result.text = text;
    result.textKind = "pdf_text";
    result.minutes = minutesToRead(text);
  } else {
    result.notes.push("The text in this PDF couldn't be read.");
  }
  result.found = true;
}

/** The HTML of a page, if robots.txt allows and it is one. Pictures and PDFs are taken in here. */
async function openPage(url: string, result: LinkExtraction, label: string, timeoutMs?: number) {
  // Refuse private and local addresses first (throws "blocked"), so the
  // reason shown is the real one and robots.txt is never requested there.
  assertFetchableUrl(url);
  if (!(await robotsAllow(url))) {
    result.notes.push(
      `${label} doesn't allow automated access to this page, so only the link was kept.`,
    );
    return null;
  }
  result.aiOptOut = await aiOptOuts(url);
  const response = await safeFetch(url, { maxBytes: PAGE_MAX, allowTruncated: true, timeoutMs });
  // A short link may have led to somebody's own file.
  result.unlisted ||=
    sharedByLink(response.url) || asksNotToBeFound(response.headers["x-robots-tag"]);
  if (response.contentType.startsWith("image/")) {
    result.imageUrl ??= response.url;
    result.typeHint ??= "image";
    result.found = true;
    return null;
  }
  if (response.contentType.includes("application/pdf")) {
    await takePdf(response, result);
    return null;
  }
  if (!response.contentType.includes("html")) {
    result.notes.push("This link isn't a web page, so no details could be read.");
    return null;
  }
  return { html: decodeHtml(response.body, response.contentType), url: response.url };
}

/** Reads one HTML page into `result` (if robots.txt allows). */
async function readPage(url: string, result: LinkExtraction, label: string) {
  const opened = await openPage(url, result, label);
  if (opened) takePage(opened, result);
}

function takePage(response: { html: string; url: string }, result: LinkExtraction) {
  const { html } = response;
  const page = parsePage(html, response.url);
  const m = page.meta;
  result.unlisted ||= asksNotToBeFound(m.robots, m.googlebot);
  const structured = structuredFromJsonLd(page.jsonLd);
  const paper = paperFrom(page, response.url);
  if (paper) {
    const { authors, abstract, publishedAt } = paper;
    result.paper = paper;
    result.title ??= short(m.citation_title, TITLE_MAX);
    result.description ??= short(abstract, DESCRIPTION_MAX);
    result.author ??=
      short(authors.length > 3 ? `${authors[0]} et al.` : authors.join(", "), 200) ?? null;
    result.publishedAt ??= isoDate(publishedAt);
    result.typeHint ??= "article";
  }

  result.title ??= short(
    m["og:title"] ?? m["twitter:title"] ?? structured?.title ?? page.title,
    TITLE_MAX,
  );
  result.description ??= short(
    m["og:description"] ?? m["twitter:description"] ?? m.description ?? structured?.description,
    DESCRIPTION_MAX,
  );
  result.siteName ??= short(m["og:site_name"] ?? m["application-name"], 120);
  if (result.title) {
    const split = splitSiteFromTitle(result.title, response.url, result.siteName);
    result.title = split.title;
    result.siteName ??= split.siteName;
  }
  // The account of whoever wrote it, unless it's the site's own.
  const account = m["twitter:creator"];
  const writer = account?.startsWith("@") && account !== m["twitter:site"] ? account : undefined;
  const metaAuthor = m.author ?? m["article:author"] ?? writer;
  result.author ??= short(
    metaAuthor && !/^https?:/.test(metaAuthor) ? metaAuthor : structured?.author,
    200,
  );
  result.publishedAt ??=
    isoDate(
      m["article:published_time"] ??
        m["og:published_time"] ??
        m.datepublished ??
        m["date"] ??
        m.uploaddate,
    ) ??
    structured?.publishedAt ??
    null;
  // An encyclopedia's articles have no one author, and the day they were begun says nothing.
  if (/\.wikipedia\.org$/.test(new URL(response.url).hostname)) {
    result.author = null;
    result.publishedAt = null;
    if (result.structured) result.structured.details = {};
  }
  const picture = httpUrl(
    m["og:image:secure_url"] ??
      m["og:image"] ??
      m["twitter:image"] ??
      m["twitter:image:src"] ??
      structured?.imageUrl,
    response.url,
  );
  // Every paper on a site would otherwise look the same.
  if (!(paper && picture && /logo/i.test(picture))) result.imageUrl ??= picture;
  result.faviconUrl ??= page.icons[0] ?? new URL("/favicon.ico", response.url).toString();
  result.structured ??= structured;

  const ogType = (m["og:type"] ?? "").toLowerCase();
  if (!result.typeHint) {
    if (structured) result.typeHint = structured.type;
    else if (mediaHintFromOgType(ogType)) result.typeHint = mediaHintFromOgType(ogType);
    else if (ogType.startsWith("video")) result.typeHint = "video";
    else if (ogType === "article") result.typeHint = "article";
    else if (ogType === "product" || m["product:price:amount"]) result.typeHint = "product";
  }

  if (!result.text) {
    const article = readArticle(html);
    const published = structured?.text ?? "";
    // Its paragraphs and headings, unless the page itself hands over much more.
    const readable =
      article && article.text.length >= published.length * 0.6 ? article.text : published;
    if (readable && !(paper && readable.length < WHOLE_PAPER_MIN)) {
      result.text = readable;
      result.textKind = "article";
      result.minutes = minutesToRead(readable);
      result.page.parts = article?.parts ?? [];
      result.description ??= beginningOf(readable);
    }
  }
  if (!result.topics.length) {
    const words = (m.news_keywords ?? m.keywords ?? "").split(/[,;]/);
    // A page that lists dozens isn't saying what it's about.
    const keywords = words.length <= 15 ? words : [];
    result.topics = topicsFrom([...page.repeated["article:tag"], ...keywords]);
  }
  result.found ||= Boolean(result.title || result.description || result.imageUrl);
}

/** What a video's maker wrote about it, and the chapters in there. */
function takeDescription(description: string | null | undefined, result: LinkExtraction) {
  if (!description) return;
  result.description = leadOf(description) ?? short(description, 300);
  result.page.parts = chaptersIn(description);
  if (description.length > 200) {
    result.text = description.slice(0, 20_000);
    result.textKind = "description";
  }
}

function takeVideoDetails(result: LinkExtraction, duration: string | null) {
  result.structured = {
    type: "video",
    title: null,
    description: null,
    author: null,
    publishedAt: null,
    imageUrl: null,
    details: {
      ...(result.author ? { creator: result.author } : {}),
      ...(duration ? { duration } : {}),
      ...(result.publishedAt ? { published: result.publishedAt.slice(0, 10) } : {}),
    },
    text: null,
  };
}

const CAPTIONS = {
  yes: {
    status: "not_retrieved",
    note: "This video has captions, but YouTube only lets its owner download them.",
  },
  no: { status: "unavailable", note: "This video has no captions." },
} as const;

async function youtube(url: URL, result: LinkExtraction) {
  result.embedProvider = "YouTube";
  result.startSeconds = parseStartTime(url.searchParams.get("t"));
  const id = youtubeId(url.toString());

  // A channel or a playlist is a page like any other.
  if (!id) return readPage(url.toString(), result, "YouTube");

  try {
    const data = await oembed("https://www.youtube.com/oembed", url.toString());
    result.title = short(data.title, TITLE_MAX);
    result.author = short(data.author_name, 200);
    result.imageUrl = httpUrl(data.thumbnail_url);
    result.siteName = "YouTube";
    result.typeHint ??= mediaHintFromTitle(result.title);
    result.found = true;
  } catch (error) {
    if (
      error instanceof FetchError &&
      (error.status === 401 || error.status === 403 || error.status === 404)
    ) {
      result.notes.push(
        "This video is private, removed or can't be embedded, so only the link was kept.",
      );
      return;
    }
    throw error;
  }

  // The official Data API has it all, when the server has a YouTube API key.
  const key = serverEnv().YOUTUBE_API_KEY;
  if (key) {
    try {
      const data = await safeFetchJson<{
        items?: {
          snippet?: {
            title?: string;
            description?: string;
            publishedAt?: string;
            channelTitle?: string;
            tags?: string[];
            thumbnails?: Record<string, { url?: string }>;
          };
          contentDetails?: { duration?: string; caption?: string };
          status?: { privacyStatus?: string };
        }[];
      }>(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${id}&key=${encodeURIComponent(key)}`,
        { maxBytes: 500_000, timeoutMs: 6000 },
      );
      const video = data.items?.[0];
      if (video?.snippet) {
        const { snippet, contentDetails, status } = video;
        takeDescription(snippet.description, result);
        result.unlisted = status?.privacyStatus === "unlisted";
        result.publishedAt = isoDate(snippet.publishedAt);
        result.author ??= short(snippet.channelTitle, 200);
        result.topics = topicsFrom(snippet.tags ?? []);
        const thumbs = snippet.thumbnails ?? {};
        result.imageUrl = httpUrl(thumbs.maxres?.url ?? thumbs.high?.url) ?? result.imageUrl;
        const parts = contentDetails?.duration?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
        if (parts) {
          const [h, m, s] = parts.slice(1).map((part) => Number(part ?? 0));
          result.seconds = h * 3600 + m * 60 + s || null;
        }
        result.transcript = contentDetails?.caption === "true" ? CAPTIONS.yes : CAPTIONS.no;
        takeVideoDetails(result, formatDuration(contentDetails?.duration));
        return;
      }
    } catch {
      result.notes.push("Extra video details from the YouTube API weren't available.");
    }
  }

  // Its public page says the same, if robots.txt allows.
  try {
    const address = `https://www.youtube.com/watch?v=${id}`;
    // A big page for what's needed of it.
    const opened = await openPage(address, result, "YouTube", 15_000);
    const video = opened && readWatchPage(opened.html);
    if (video) {
      takeDescription(video.description, result);
      result.unlisted = video.unlisted;
      result.publishedAt = isoDate(video.publishedAt);
      result.imageUrl = httpUrl(video.imageUrl) ?? result.imageUrl;
      result.topics = topicsFrom(video.topics);
      result.seconds = video.seconds;
      result.transcript = video.captions ? CAPTIONS.yes : CAPTIONS.no;
      takeVideoDetails(result, video.seconds ? lengthInWords(video.seconds) : null);
      return;
    }
    if (opened) {
      takePage(opened, result);
      // What stands around a video isn't an article.
      Object.assign(result, { text: null, textKind: null, minutes: null });
      result.page.parts = [];
    }
  } catch {
    // Its title, maker and picture are enough for now.
    result.retryable = true;
  }
  result.transcript = { status: "not_checked" };
  // Whoever has the link gets its title, too, so that doesn't mean it's public.
  result.unlisted ||= null;
}

/** A project on GitHub, from GitHub itself. */
async function project(address: string, result: LinkExtraction) {
  const wanted = repositoryIn(address);
  if (!wanted) return readPage(address, result, "GitHub");
  let found: Repository;
  try {
    found = await readRepository(wanted);
  } catch {
    // Gone, private, or asked too often this hour: its page knows, or says so.
    await readPage(address, result, "GitHub");
    if (result.found) {
      result.title = `${wanted.owner}/${wanted.name}`;
      result.author = wanted.owner;
      result.typeHint = "website";
      if (result.text) result.textKind = "readme";
      result.minutes = null;
    }
    return;
  }
  const { readme, description, topics, ...repository } = found;
  result.title = `${found.owner}/${found.name}`;
  result.author = found.owner;
  result.description = short(description, DESCRIPTION_MAX);
  result.imageUrl = repositoryPicture(found);
  result.faviconUrl = "https://github.com/favicon.ico";
  result.typeHint = "website";
  result.repository = repository;
  result.page = { parts: readme?.parts ?? [], features: readme?.features ?? [] };
  result.topics = topicsFrom(topics);
  if (readme && readme.text.length > 80) {
    result.text = readme.text.slice(0, 100_000);
    result.textKind = "readme";
  }
  result.aiOptOut = await aiOptOuts(address).catch(() => []);
  result.found = true;
}

/** A page of the Wikibooks Cookbook: the recipe itself, which it says nowhere a machine expects it. */
async function cookbook(url: string, result: LinkExtraction) {
  const recipe = await readCookbookLink(url)?.catch(() => null);
  if (!recipe) return false;
  const { title, description, details, imageUrl, source } = recipe;
  const nothing = { title: null, description: null, author: null, publishedAt: null };
  Object.assign(result, {
    title,
    description,
    imageUrl,
    siteName: source,
    typeHint: "recipe",
    structured: { ...nothing, type: "recipe", imageUrl: null, details, text: null },
    found: true,
  } satisfies Partial<LinkExtraction>);
  return true;
}

/** Reads everything available about a link. Never throws for an unreachable page. */
export async function extractLink(canonicalUrl: string): Promise<LinkExtraction> {
  const result = empty();
  const url = new URL(canonicalUrl);
  const info = describeLink(canonicalUrl);
  result.siteName = info.platform ? info.source : null;
  result.unlisted = sharedByLink(canonicalUrl);

  try {
    switch (info.platform) {
      case "youtube":
        await youtube(url, result);
        break;
      case "github":
        await project(canonicalUrl, result);
        break;
      case "tiktok": {
        const data = await oembed("https://www.tiktok.com/oembed", canonicalUrl);
        result.title = short(data.title, TITLE_MAX);
        result.author = short(data.author_name, 200);
        result.imageUrl = httpUrl(data.thumbnail_url);
        result.embedProvider = "TikTok";
        if (data.title && data.title.length > 40) {
          result.text = short(data.title, 5000);
          result.textKind = "post";
        }
        result.found = true;
        break;
      }
      case "x": {
        const data = await oembed(
          "https://publish.twitter.com/oembed",
          canonicalUrl,
          "&omit_script=1&dnt=true",
        );
        // The post itself, without the line that says who wrote it and when.
        const said = data.html?.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? data.html;
        const post = said
          ? clean(htmlToText(said.replace(/<a[^>]*>pic\.twitter[^<]*<\/a>/gi, "")))
          : null;
        result.author = short(data.author_name, 200);
        result.text = post ? post.slice(0, 5000) : null;
        result.textKind = post ? "post" : null;
        result.title = post ? short(post.split(/[.!?\n]/)[0], 120) : null;
        result.embedProvider = "X";
        result.found = Boolean(post);
        break;
      }
      case "reddit": {
        // Only posts can be asked about.
        if (!url.pathname.includes("/comments/")) {
          await readPage(canonicalUrl, result, "Reddit");
          break;
        }
        const data = await oembed("https://www.reddit.com/oembed", canonicalUrl);
        result.title = short(data.title, TITLE_MAX);
        result.author = short(data.author_name, 200);
        result.embedProvider = "Reddit";
        result.found = Boolean(data.title);
        break;
      }
      case "pinterest": {
        const data = await oembed("https://www.pinterest.com/oembed.json", canonicalUrl);
        result.title = short(data.title, TITLE_MAX);
        result.author = short(data.author_name, 200);
        result.imageUrl = httpUrl(data.thumbnail_url);
        result.embedProvider = "Pinterest";
        result.found = Boolean(data.title || data.thumbnail_url);
        break;
      }
      case "instagram":
      case "facebook":
      case "threads":
        // Meta's oEmbed API needs a registered app token; the public page is
        // tried instead, and usually only allows signed-in visitors.
        await readPage(canonicalUrl, result, info.source);
        if (!result.found && !result.notes.length) {
          result.notes.push(
            `${info.source} only shows posts to signed-in visitors, so only the link was kept.`,
          );
        }
        break;
      default:
        if (await cookbook(canonicalUrl, result)) break;
        await readPage(paperPage(canonicalUrl), result, "This site");
    }
  } catch (error) {
    const reason =
      error instanceof FetchError
        ? error.code === "blocked"
          ? "This link points to a private or local address, so it wasn't opened."
          : error.code === "timeout"
            ? "The page took too long to respond."
            : error.code === "too_large"
              ? "The page was too large to read."
              : error.code === "http"
                ? error.status === 404
                  ? "The page wasn't found."
                  : error.status === 401 || error.status === 403
                    ? "The page doesn't allow automated access."
                    : `The site returned an error (${error.status}).`
                : "The page couldn't be reached."
        : "The page couldn't be read.";
    result.notes.push(reason);
    result.retryable =
      !(error instanceof FetchError) ||
      error.code === "timeout" ||
      error.code === "network" ||
      (error.code === "http" && (error.status ?? 0) >= 500);
    if (error instanceof FetchError && error.code === "blocked") {
      result.notes = [reason];
    }
  }

  result.notes = [...new Set(result.notes)];
  return result;
}
