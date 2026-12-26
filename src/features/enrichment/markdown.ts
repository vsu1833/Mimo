import { clean, htmlToText } from "./html";
import type { Part } from "./notes";

/**
 * Reads a project's README: its text without badges, pictures and markup, its
 * headings, and the features it lists itself. Nothing is rendered as HTML.
 */

export interface MarkdownText {
  text: string;
  parts: Part[];
  features: string[];
}

const FEATURES =
  /^(the |our )?((key|main|core|notable|top) )?(features?|highlights|capabilities|what'?s (inside|included|in the box)|what (it|you) (does|can do)|why \S.*)\??$/i;
/** Headings every README has, and nobody saves a project for. */
const HOUSEKEEPING =
  /^(table of )?contents?$|^(the |our |current |core |former )*(project )?(team|people|members?)\b|^(licen[cs]e|contribut|sponsor|backer|acknowledg|credit|author|maintainer|changelog|code of conduct|support|donat|star history|badges?|contact|community|security|thanks|related|citation|disclaimer|versioning|funding)/i;

/** One line of Markdown as plain words. */
function plain(line: string) {
  return clean(
    htmlToText(
      line
        // Badges and pictures say nothing in words.
        .replace(/\[?!\[[^\]]*\](\([^)]*\)|\[[^\]]*\])\]?(\([^)]*\)|\[[^\]]*\])?/g, " ")
        .replace(/\[([^\]]*)\](\([^)]*\)|\[[^\]]*\])/g, "$1")
        .replace(/<((https?:|mailto:)[^>]+)>/g, "$1")
        .replace(/(\*\*|__)(?=\S)(.+?)\1/g, "$2")
        .replace(/(^|[^\w*])\*(?=\S)([^*]+)\*(?!\w)/g, "$1$2")
        .replace(/`+([^`]+)`+/g, "$1")
        .replace(/(^|\s):[a-z0-9_+-]+:(?=\s|$)/g, "$1")
        .replace(/\\([!-/:-@[-`{-~])/g, "$1"),
    ),
  );
}

/** What a heading is really called: without the emoji in front of it. */
const named = (heading: string) => heading.replace(/^[^\p{L}\p{N}]+|[\s:]+$/gu, "").slice(0, 120);

export function readMarkdown(source: string): MarkdownText {
  const lines = source
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    // Titles are often centered with HTML.
    .replace(
      /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi,
      (_, level: string, inner: string) =>
        `\n${"#".repeat(Number(level))} ${inner.replace(/\s+/g, " ")}\n`,
    )
    .split("\n");

  const out: string[] = [];
  const headings: { level: number; title: string }[] = [];
  const features: string[] = [];
  let code = false;
  /** The heading whose list is being read, if it's about features. */
  let listing: { level: number; indent?: number } | null = null;
  /** The list of what's further down says nothing itself. */
  let contents = false;

  lines.forEach((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) {
      code = !code;
      return;
    }
    if (code) {
      out.push(line.trimEnd());
      return;
    }
    // Definitions of links, the line under a table's head, and rules.
    if (/^\s*\[[^\]]+\]:\s*\S+/.test(line) || /^[\s|:=_*-]+$/.test(line)) {
      out.push("");
      return;
    }
    const marked = line.match(/^ {0,3}(#{1,6})\s+(.+?)[\s#]*$/);
    const underlined =
      !marked && line.trim() && /^ {0,3}(=+|-{3,})\s*$/.test(lines[index + 1] ?? "")
        ? lines[index + 1].includes("=")
          ? 1
          : 2
        : null;
    const level = marked ? marked[1].length : underlined;
    if (level) {
      const title = named(plain(marked ? marked[2] : line));
      if (listing && level <= listing.level) listing = null;
      contents = /^(table of )?contents?$/i.test(title);
      if (!title || contents) return;
      if (FEATURES.test(title)) listing = { level };
      headings.push({ level, title });
      out.push("", title);
      return;
    }
    const item = line.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.+)$/);
    if (contents && (item || !line.trim())) return;
    const text = plain((item ? item[2] : line).replace(/^\s*>\s?/, "").replace(/\s*\|\s*/g, " "));
    // What's indented below an entry only explains that entry.
    if (item && listing && item[1].length <= (listing.indent ??= item[1].length) + 1 && text) {
      features.push(text.replace(/^[^\p{L}\p{N}"“]+/u, "").slice(0, 220));
    }
    out.push(item && text ? `- ${text}` : text);
  });

  const useful = headings.filter(({ title }) => !HOUSEKEEPING.test(title));
  const main = useful.filter(({ level }) => level === 2);
  const chosen = main.length >= 2 ? main : useful.slice(1);
  return {
    text: out
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    parts: chosen.slice(0, 20).map(({ title }) => ({ title })),
    features: [...new Set(features)].filter(Boolean).slice(0, 12),
  };
}
