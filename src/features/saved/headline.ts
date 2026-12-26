import { lengthInWords } from "@/features/enrichment/notes";
import { detailFields, itemDetails, itemLinkInfo } from "@/features/library/details";
import { formatBytes } from "@/features/library/files";
import { itemTypeMeta } from "@/features/library/item-types";
import { itemSourceLabel, originalFile, type LibraryItem } from "@/features/library/types";
import { formatFullDate, pluralize } from "@/lib/format";

/** What's known about something that was saved, in the words its page says it with. */

export type Fact =
  | { name: string; value: string; href?: string }
  /** When something was done with it: a moment, which falls on the day it is for the reader. */
  | { name: string; at: string };

/** "2009-10-25" → "Oct 25, 2009"; anything else as it was written. */
const day = (value: string) =>
  /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value))
    ? formatFullDate(value)
    : value;

/** "Ada Lovelace, Alan Turing and 6 others" */
function names(all: string[]) {
  return all.length > 3
    ? `${all.slice(0, 2).join(", ")} and ${pluralize(all.length - 2, "other")}`
    : all.join(", ");
}

/** A web address the way people say it: "example.com/docs". */
const bare = (address: string) => address.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

const isOwnWords = (item: LibraryItem) => item.type === "note" || item.type === "quote";

/** What the lines around the title say already. */
const IN_HEADLINE = new Set(["author", "creator", "published", "duration"]);

function documentInfo(item: LibraryItem) {
  const { page_count: pages, author } = (item.metadata.document ?? {}) as Record<string, unknown>;
  return {
    pages: typeof pages === "number" && pages > 0 ? pages : null,
    author: typeof author === "string" && author ? author : null,
  };
}

export function savedHeadline(item: LibraryItem): {
  /** What it is: "Video", "Project". */
  label: string;
  /** "YouTube", "19 min", "by Jane Doe", "Oct 25, 2009" */
  facts: string[];
  /** For one's own words, when they were written. */
  written?: string;
} {
  const details = itemDetails(item);
  const link = itemLinkInfo(item);
  const said = (key: string) => (typeof details[key] === "string" ? details[key] : null);
  // More exact than the type it's kept as.
  const label = link.repository ? "Project" : link.paper ? "Paper" : itemTypeMeta[item.type].label;
  if (isOwnWords(item)) return { label, facts: [], written: item.createdAt };

  const { pages, author } = documentInfo(item);
  const source = itemSourceLabel(item);
  const length = link.seconds
    ? lengthInWords(link.seconds)
    : (said("duration") ??
      (pages ? pluralize(pages, "page") : link.minutes ? `${link.minutes} min read` : null));
  const by = link.paper?.authors.length
    ? names(link.paper.authors)
    : (said("author") ?? said("creator") ?? link.author ?? author);
  const published = said("published") ?? link.publishedAt;
  const facts = [
    source === label ? null : source,
    length,
    // A project's name says whose it is.
    by && !item.title.startsWith(`${by}/`) ? `by ${by}` : null,
    published && day(published),
  ];
  return { label, facts: facts.filter((fact): fact is string => Boolean(fact)) };
}

/** The rest of what's known, for the list beside it. */
export function savedFacts(item: LibraryItem): Fact[] {
  const details = itemDetails(item);
  const { repository, paper } = itemLinkInfo(item);
  const file = originalFile(item);
  const facts: Fact[] = [];
  const add = (name: string, value: string | null | undefined, href?: string) => {
    if (value) facts.push({ name, value, ...(href ? { href } : {}) });
  };

  for (const { key, label, kind } of detailFields(item.type)) {
    const value = details[key];
    if (kind !== "text" || IN_HEADLINE.has(key) || typeof value !== "string") continue;
    const address = key === "website" && /^https?:\/\//.test(value) ? value : null;
    add(label, address ? bare(address) : day(value), address ?? undefined);
  }
  if (repository) {
    add("Language", repository.language);
    add("License", repository.license);
    if (repository.homepage) add("Website", bare(repository.homepage), repository.homepage);
    if (repository.updatedAt) add("Last updated", day(repository.updatedAt));
    if (repository.archived) add("State", "Archived: its makers no longer work on it");
  }
  if (paper) {
    if (paper.authors.length > 3) add("Authors", paper.authors.join(", "));
    add("Journal", paper.journal);
    if (paper.doi) add("DOI", paper.doi, `https://doi.org/${encodeURI(paper.doi)}`);
    if (paper.pdfUrl) add("PDF", "Open the whole paper", paper.pdfUrl);
  }
  if (file) {
    add("File", file.fileName);
    add(
      "Size",
      [
        file.byteSize ? formatBytes(file.byteSize) : null,
        file.width && file.height ? `${file.width} × ${file.height}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  if (!isOwnWords(item)) facts.push({ name: "Saved", at: item.createdAt });
  if (item.archivedAt) facts.push({ name: "Archived", at: item.archivedAt });
  return facts;
}
