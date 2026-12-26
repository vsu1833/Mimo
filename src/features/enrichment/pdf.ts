import { inflateSync } from "node:zlib";

/**
 * Best-effort text from a PDF without any dependency: decompresses content
 * streams and reads the text-showing operators. Works for most text-based
 * PDFs that use standard fonts; scanned PDFs and some embedded-font encodings
 * yield little or nothing, in which case `text` is null (never guessed).
 */

export interface PdfInfo {
  title: string | null;
  author: string | null;
  pageCount: number | null;
  text: string | null;
}

const MAX_STREAMS = 400;
const MAX_TEXT = 100_000;
/** How long the server is kept from everything else at a time, in milliseconds. */
const MAX_BUSY = 20;

const tidy = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

function unescapeLiteral(raw: string) {
  // Per the PDF spec, a backslash before any other character is ignored.
  return raw.replace(/\\([0-7]{1,3}|\r?\n|[\s\S])/g, (_, code: string) => {
    switch (code) {
      case "n":
        return "\n";
      case "r":
        return "\r";
      case "t":
        return "\t";
      case "b":
      case "f":
        return "";
      case "(":
      case ")":
      case "\\":
        return code;
      default:
        if (/^[0-7]+$/.test(code)) return String.fromCharCode(parseInt(code, 8));
        if (code === "\n" || code === "\r\n") return ""; // line continuation
        return code;
    }
  });
}

function decodeBytes(text: string) {
  // UTF-16BE with BOM (common for /Title).
  if (text.startsWith("\u00fe\u00ff")) {
    let out = "";
    for (let i = 2; i + 1 < text.length; i += 2) {
      out += String.fromCharCode((text.charCodeAt(i) << 8) | text.charCodeAt(i + 1));
    }
    return out;
  }
  return text;
}

function hexToString(hex: string) {
  const clean = hex.replace(/[^0-9a-f]/gi, "");
  let out = "";
  for (let i = 0; i + 1 < clean.length; i += 2)
    out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
  // Two-byte codes with a zero high byte: treat as UTF-16BE.
  if (out.length >= 2 && /^(\u0000[\u0020-\u00ff])+$/.test(out)) return out.replace(/\u0000/g, "");
  return out;
}

/** Text drawn by one content stream. */
export function textFromContentStream(content: string) {
  const lines: string[] = [];
  let line = "";
  const flush = () => {
    if (line.trim()) lines.push(line.replace(/\s+/g, " ").trim());
    line = "";
  };

  for (const block of content.matchAll(/BT([\s\S]*?)ET/g)) {
    const body = block[1];
    const tokens = body.matchAll(
      /\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]*>|\[(?:\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]*>|[^\]])*\]|-?\d*\.?\d+|\/[^\s/\[\]()<>]+|[A-Za-z'"*]+/g,
    );
    let pendingY = 0;
    const stack: string[] = [];
    for (const [token] of tokens) {
      if (token === "Tj" || token === "'" || token === '"') {
        if (token !== "Tj") flush();
        const str = stack.pop();
        if (str !== undefined) line += str;
      } else if (token === "TJ") {
        const arr = stack.pop();
        if (arr !== undefined) line += arr;
      } else if (token === "T*") {
        flush();
      } else if (token === "Td" || token === "TD") {
        if (Math.abs(pendingY) > 0.1) flush();
        else line += line.endsWith(" ") ? "" : " ";
      } else if (token === "Tm") {
        flush();
      } else if (token.startsWith("(")) {
        stack.push(decodeBytes(unescapeLiteral(token.slice(1, -1))));
      } else if (token.startsWith("<")) {
        stack.push(hexToString(token.slice(1, -1)));
      } else if (token.startsWith("[")) {
        let text = "";
        for (const [part] of token
          .slice(1, -1)
          .matchAll(/\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]*>|-?\d*\.?\d+/g)) {
          if (part.startsWith("(")) text += decodeBytes(unescapeLiteral(part.slice(1, -1)));
          else if (part.startsWith("<")) text += hexToString(part.slice(1, -1));
          else if (Number(part) < -200) text += " ";
        }
        stack.push(text);
      } else if (/^-?\d*\.?\d+$/.test(token)) {
        pendingY = Number(token);
        stack.length = 0;
      } else {
        stack.length = 0;
      }
    }
    flush();
  }
  return lines.join("\n");
}

/** Share of characters that look like ordinary text. */
function readability(text: string) {
  if (!text) return 0;
  const ok = text.match(/[\p{L}\p{N}\s.,;:!?'"()\-–—%&/€$£]/gu)?.length ?? 0;
  return ok / text.length;
}

/**
 * Reads what a PDF is called and says. Someone else may be opening a page while
 * a whole book is read here, so it takes breaks, and stops reading pages once
 * it has as much text as is kept.
 */
export async function readPdf(bytes: Buffer): Promise<PdfInfo> {
  const raw = bytes.toString("latin1");
  const pageCount = raw.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? null;

  /** What the document says about itself is here, or in one of these. */
  const about = [raw];
  const pages: string[] = [];
  let length = 0;
  let since = performance.now();
  let index = 0;
  let count = 0;
  const streamPattern = /stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = streamPattern.exec(raw)) && count < MAX_STREAMS) {
    const start = match.index + match[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    const dictStart = raw.lastIndexOf("<<", match.index);
    const dict = dictStart >= 0 && dictStart > index - 1 ? raw.slice(dictStart, match.index) : "";
    index = end;
    streamPattern.lastIndex = end + 9;
    count += 1;
    if (/\/Subtype\s*\/Image|\/FontFile|\/Length1|\/Type\s*\/XRef|\/ICCBased|\/N \d/.test(dict))
      continue;
    // A page's own content never says what type it is; forms on it do.
    const isPage = !/\/Type(?!\s*\/XObject)/.test(dict);
    if (isPage && length > MAX_TEXT) continue;
    const data = bytes.subarray(start, end);
    try {
      const content = /FlateDecode/.test(dict)
        ? inflateSync(data, { maxOutputLength: 5_000_000 }).toString("latin1")
        : /\/Filter/.test(dict)
          ? ""
          : data.toString("latin1");
      const text = /BT[\s\S]*?ET/.test(content) ? textFromContentStream(content) : "";
      if (text && length <= MAX_TEXT) {
        pages.push(text);
        length += tidy(text).length;
      }
      if (!isPage) about.push(content);
    } catch {
      // Damaged or unsupported stream: skip it.
    }
    if (performance.now() - since > MAX_BUSY) {
      await new Promise(setImmediate);
      since = performance.now();
    }
  }

  const everything = about.join("\n");
  const literal = (key: string) => {
    const found = everything.match(new RegExp(`/${key}\\s*\\(((?:\\\\.|[^\\\\)])*)\\)`));
    if (found) return decodeBytes(unescapeLiteral(found[1])).trim() || null;
    const hex = everything.match(new RegExp(`/${key}\\s*<([0-9a-fA-F\\s]+)>`));
    return hex ? decodeBytes(hexToString(hex[1])).trim() || null : null;
  };
  const xmpTitle =
    everything.match(/<dc:title>[\s\S]*?<rdf:li[^>]*>([^<]+)<\/rdf:li>/)?.[1]?.trim() ?? null;

  let text = tidy(pages.join("\n\n"));
  if (text.length < 20 || readability(text) < 0.85) text = "";

  const title = literal("Title") ?? xmpTitle;
  return {
    title: title && readability(title) > 0.9 ? title.slice(0, 300) : null,
    author: (() => {
      const author = literal("Author");
      return author && readability(author) > 0.9 ? author.slice(0, 200) : null;
    })(),
    pageCount,
    text: text ? text.slice(0, MAX_TEXT) : null,
  };
}
