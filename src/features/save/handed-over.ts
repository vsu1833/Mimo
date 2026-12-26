import { parseLink } from "@/features/library/links";
import { TEXT_MAX, TITLE_MAX } from "@/features/library/schema";
import type { SaveStart } from "./types";

/**
 * What people bring from elsewhere: pasted anywhere in the app, or handed over
 * by another app at `/save` (a phone's Share menu). It's only made out here.
 * Saving it takes a click, whoever sent them: any website could link to
 * `/save`.
 */

/** Text that is an address rather than a name. */
export function linkIn(text: string) {
  const value = text.trim();
  if (
    !/^(https?:\/\/|www\.)\S+$/i.test(value) &&
    !/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}\/\S*$/i.test(value)
  ) {
    return null;
  }
  const link = parseLink(value);
  return link.ok ? link.url : null;
}

const count = (text: string, what: string) => text.split(what).length - 1;

/** The addresses written in a text, without the punctuation that follows them. */
function addressesIn(text: string) {
  const found = (text.match(/https?:\/\/[^\s<>"“”«»]+/gi) ?? []).flatMap((written) => {
    let address = written.replace(/[.,;:!?'’*]+$/, "");
    // "(see https://example.com)", but not ".../wiki/Foo_(bar)".
    while (address.endsWith(")") && count(address, ")") > count(address, "(")) {
      address = address.slice(0, -1).replace(/[.,;:!?'’*]+$/, "");
    }
    const link = parseLink(address);
    return link.ok ? [link.url] : [];
  });
  return [...new Set(found)];
}

const tidy = (text: string | null | undefined) => text?.replace(/\s+/g, " ").trim() ?? "";

/**
 * How saving starts with what another app says about something. Many put its
 * address in the text; words without one are a note.
 */
export function handedOver({
  url,
  title,
  text,
}: {
  url?: string | null;
  title?: string | null;
  text?: string | null;
}): SaveStart {
  const link =
    linkIn(url ?? "") ??
    [url, text, title].flatMap((one) => addressesIn(one ?? "")).find(Boolean) ??
    linkIn(text ?? "");
  if (link) {
    const name = tidy(title);
    return addressesIn(name).length || linkIn(name) || !name
      ? { add: "link", url: link }
      : { add: "link", url: link, title: name.slice(0, TITLE_MAX) };
  }
  const words = [...new Set([title?.trim(), text?.trim()])].filter(Boolean).join("\n\n");
  return words ? { add: "note", text: words.slice(0, TEXT_MAX) } : { find: "all" };
}

/** Longer than this it's a text with a link in it, not a link with a few words. */
const MESSAGE_MAX = 600;

/**
 * Something pasted on a page rather than into a field: a link, also in the
 * message it was sent with, a picture or a PDF is there to be saved. Anything
 * else isn't, and null.
 */
export function pasted(files: File[], text: string): SaveStart | null {
  const file = files.find(({ type }) => type.startsWith("image/") || type === "application/pdf");
  const link = linkIn(text) ?? (text.length <= MESSAGE_MAX ? onlyOne(addressesIn(text)) : null);
  if (link) return { add: "link", url: link };
  return file ? { add: file.type === "application/pdf" ? "pdf" : "image", file } : null;
}

const onlyOne = <T>(all: T[]) => (all.length === 1 ? all[0] : null);
