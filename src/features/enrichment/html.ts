import type { Part } from "./notes";

/**
 * Lightweight HTML reading for link previews: <title>, <meta> (OpenGraph,
 * Twitter cards, standard and itemprop tags), icon and canonical links,
 * JSON-LD blocks and the readable text of an article. Pure string processing:
 * nothing is executed and no DOM is built. All output is plain text.
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
  reg: "®",
  trade: "™",
  middot: "·",
  bull: "•",
  deg: "°",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  times: "×",
  eacute: "é",
  egrave: "è",
  aacute: "á",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  ntilde: "ñ",
  uuml: "ü",
  ouml: "ö",
  auml: "ä",
  ccedil: "ç",
};

export function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, entity: string) => {
    if (entity[0] === "#") {
      const code =
        entity[1] === "x" || entity[1] === "X"
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return "";
      // Drop control characters and bidi overrides that could disguise text.
      if (code < 32 && code !== 9 && code !== 10) return " ";
      if ((code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)) return "";
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? whole;
  });
}

/** Plain text from an HTML fragment: tags removed, entities decoded, whitespace collapsed. */
export function htmlToText(html: string) {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|template|svg)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function attributes(tag: string) {
  const result: Record<string, string> = {};
  const pattern = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  // Skip the tag name.
  const inner = tag.replace(/^<\s*[a-z0-9-]+/i, "");
  for (const match of inner.matchAll(pattern)) {
    result[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return result;
}

/** Decodes a page body using its declared charset (header or <meta charset>). */
export function decodeHtml(body: Buffer, contentType: string) {
  const fromHeader = contentType.match(/charset=([\w-]+)/i)?.[1];
  const head = body.subarray(0, 2048).toString("latin1");
  const fromMeta = head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? undefined;
  const label = (fromHeader ?? fromMeta ?? "utf-8").toLowerCase();
  try {
    return new TextDecoder(label).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}

export interface PageMeta {
  title: string | null;
  /** Every <meta> value by lower-cased property/name/itemprop, first one wins. */
  meta: Record<string, string>;
  /** Values of the few that are given once per author or topic, all of them. */
  repeated: Record<"citation_author" | "article:tag", string[]>;
  icons: string[];
  canonical: string | null;
  lang: string | null;
  jsonLd: Record<string, unknown>[];
}

export function parsePage(html: string, baseUrl: string): PageMeta {
  const meta: Record<string, string> = {};
  const repeated: PageMeta["repeated"] = { citation_author: [], "article:tag": [] };
  for (const [tag] of html.matchAll(/<meta\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi)) {
    const attrs = attributes(tag);
    const key = (attrs.property ?? attrs.name ?? attrs.itemprop ?? "").toLowerCase();
    const value = (attrs.content ?? "").trim();
    if (key && value && !(key in meta)) meta[key] = value;
    if (value && (key === "citation_author" || key === "article:tag")) repeated[key].push(value);
  }

  const resolve = (href: string) => {
    try {
      const url = new URL(href, baseUrl);
      return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
    } catch {
      return null;
    }
  };

  const icons: string[] = [];
  let canonical: string | null = null;
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = attributes(tag);
    const rel = (attrs.rel ?? "").toLowerCase().split(/\s+/);
    if (!attrs.href) continue;
    if (rel.includes("icon") || rel.includes("apple-touch-icon")) {
      const href = resolve(attrs.href);
      if (href) icons.push(href);
    }
    if (rel.includes("canonical") && !canonical) canonical = resolve(attrs.href);
  }

  const jsonLd: Record<string, unknown>[] = [];
  for (const match of html.matchAll(
    /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    const raw = match[1]
      .replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, "")
      .replace(/^\s*<!--|-->\s*$/g, "")
      .trim();
    try {
      collectNodes(JSON.parse(raw), jsonLd);
    } catch {
      // Ignore malformed blocks; many sites have them.
    }
  }

  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  return {
    title: title ? clean(decodeEntities(title)) || null : null,
    meta,
    repeated,
    icons,
    canonical,
    lang: html.match(/<html\b[^>]*\blang=["']?([a-z-]+)/i)?.[1] ?? null,
    jsonLd,
  };
}

function collectNodes(value: unknown, out: Record<string, unknown>[], depth = 0) {
  if (depth > 4 || out.length > 50) return;
  if (Array.isArray(value)) {
    for (const entry of value) collectNodes(entry, out, depth + 1);
  } else if (value && typeof value === "object") {
    const node = value as Record<string, unknown>;
    if (node["@graph"]) collectNodes(node["@graph"], out, depth + 1);
    if (node["@type"]) out.push(node);
  }
}

export function clean(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

/** Headings that stand on nearly every page, and aren't part of what it says. */
const NOT_A_PART = new RegExp(
  `^(${[
    // As a whole heading only: "Notes on baking" is one of its own.
    "(related|references|notes|footnotes|citations|sources|bibliography|contents|comments?|tags|abstract|figures|popular|trending|recommended|share|acknowledge?ments?|funding|newsletter|subscribe|advertisement)$",
    "table of contents|on this page|in this article|see also|external links|further reading|supporting information|supplementary|author contributions|data availability|conflicts? of interest|competing interests",
    "related (articles|posts|stories|content|reading)|read (more|next|also)|more (from|stories|on this)|(you|we) (may|might) also|share this|leave a (reply|comment)|about the authors?|follow us|sign up|subscribe to|help (us )?improve|(was|did you find) this .*helpful|give (us )?feedback",
  ].join("|")})`,
  "i",
);

const PARTS_MAX = 40;
const TEXT_MAX = 100_000;

export interface ReadablePage {
  text: string;
  /** Its headings, in order. */
  parts: Part[];
}

/**
 * Readable text of an article-like page: the largest <article> (or <main>,
 * or the body) without navigation, headers, footers, forms and asides, kept
 * as paragraphs, and the headings in it. Returns null when there isn't enough
 * prose to be an article.
 */
export function readArticle(html: string, minLength = 400): ReadablePage | null {
  let body = html.replace(/<!--[\s\S]*?-->/g, " ").replace(
    // An annotation says a formula a second time, in code.
    /<(script|style|noscript|template|svg|iframe|canvas|select|button|annotation-xml|annotation)\b[\s\S]*?<\/\1>/gi,
    " ",
  );

  const articles = [...body.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)].map((m) => m[1]);
  const main = body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
  const bodyTag = body.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];
  body = articles.sort((a, b) => b.length - a.length)[0] ?? main ?? bodyTag ?? body;

  body = body.replace(/<(nav|header|footer|aside|form|figcaption)\b[\s\S]*?<\/\1>/gi, " ");

  const blocks: string[] = [];
  const headings: (Part & { level: number })[] = [];
  for (const match of body.matchAll(/<(p|h[1-4]|li|blockquote|pre)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const [, name, opening, inner] = match;
    const tag = name.toLowerCase();
    const words = clean(htmlToText(inner));
    // Left over where a footnote or an emphasized word ended.
    const text = tag === "pre" ? words : words.replace(/ +([.,)])/g, "$1");
    if (!text) continue;
    if (tag === "p" && text.length < 30) continue;
    if (tag === "li" && text.length < 20) continue;
    if (tag.startsWith("h")) {
      blocks.push(`\n${text}`);
      const title = text.replace(/^[#¶§\s]+|[#¶§\s]+$|\s*\[edit\]\s*$/g, "");
      if (tag !== "h1" && title.length <= 160 && !NOT_A_PART.test(title)) {
        const section = body
          .slice(Math.max(0, match.index - 300), match.index)
          .match(/<(?:section|div)\b([^>]*)>\s*$/i)?.[1];
        const anchor =
          attributes(`<h ${opening}>`).id ??
          inner.match(/\b(?:id|name)=["']([^"'\s]+)["']/)?.[1] ??
          (section ? attributes(`<section ${section}>`).id : undefined);
        headings.push({ level: Number(tag[1]), title, ...(anchor && { anchor }) });
      }
      continue;
    }
    blocks.push(text);
  }
  let text = blocks
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length < minLength) text = unmarkedText(body);
  if (text.length < minLength) return null;

  // The biggest headings, or the next size too when there's hardly one of those.
  const size = [2, 3, 4].find((level) => headings.filter((h) => h.level <= level).length >= 2);
  const parts = headings
    .filter((heading) => size && heading.level <= size)
    .slice(0, PARTS_MAX)
    .map(({ title, anchor }) => ({ title, ...(anchor && { anchor }) }));
  return { text: text.slice(0, TEXT_MAX), parts };
}

/** Old pages set their paragraphs apart with line breaks alone. */
function unmarkedText(body: string) {
  return body
    .replace(/\s+/g, " ")
    .replace(/<br\b[^>]*>\s*(<\/?(font|span|b|i|a)\b[^>]*>\s*)*<br\b[^>]*>/gi, "\n\n")
    .replace(/<\/?(p|div|td|tr|table|h[1-6]|li|ul|ol|hr|center|section)\b[^>]*>/gi, "\n\n")
    .split(/\n{2,}/)
    .map((block) => clean(htmlToText(block)))
    .filter((block) => block.length >= 60)
    .join("\n\n");
}

/** Only its words. */
export const extractReadableText = (html: string, minLength?: number) =>
  readArticle(html, minLength)?.text ?? null;

/**
 * An object a page's own script starts with (`marker = {…};`), or null. Reads up
 * to the brace that closes it, which isn't any brace inside a text.
 */
export function objectAfter(html: string, marker: string): Record<string, unknown> | null {
  const found = html.indexOf(marker);
  const start = found < 0 ? -1 : html.indexOf("{", found + marker.length);
  if (start < 0 || start - found > marker.length + 20) return null;
  let depth = 0;
  let quoted = false;
  for (let at = start; at < html.length; at += 1) {
    const char = html[at];
    if (quoted) {
      if (char === "\\") at += 1;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{") depth += 1;
    else if (char === "}" && --depth === 0) {
      try {
        return JSON.parse(html.slice(start, at + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
  }
  return null;
}
