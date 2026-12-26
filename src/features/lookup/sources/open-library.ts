import { typedMatch, words } from "@/lib/text-match";
import { between, bookGenres, isForeign, plainNotes, shorten } from "../parse";
import type { FoundItem, GetJson, LookupSource } from "../types";

/** Books, from the Internet Archive's Open Library: free, no account. */
const SITE = "https://openlibrary.org";

interface Doc {
  key: string;
  title: string;
  author_name?: string[];
  /** Every other way the authors' names are written, in any script. */
  author_alternative_name?: string[];
  first_publish_year?: number;
  /** How many people have it on their shelves. */
  readinglog_count?: number;
  cover_i?: number;
  cover_edition_key?: string;
  number_of_pages_median?: number;
  subject?: string[];
  /** The edition that fits the question best, when that's asked for. */
  editions?: { docs?: { key: string; title: string; cover_i?: number; language?: string[] }[] };
}

const BASICS = "key,title,author_name,author_alternative_name,first_publish_year,cover_i";
const LISTED = `${BASICS},readinglog_count`;
const WITH_EDITION = `${LISTED},editions,editions.key,editions.title,editions.cover_i,editions.language`;
const IN_FULL = `${BASICS},cover_edition_key,number_of_pages_median,subject`;

async function find(get: GetJson, q: string, limit: number, fields: string) {
  // What most people have on their shelves comes first.
  const query = new URLSearchParams({ q, limit: String(limit), fields, sort: "readinglog" });
  // It can take many seconds over words it hasn't been asked for lately.
  const data = await get<{ docs?: Doc[] }>(`${SITE}/search.json?${query}`, 15_000);
  return data.docs ?? [];
}

/**
 * The typed words, the last of which may be unfinished. That one is asked for
 * both ways: whole words are kept by their stem ("circe" as "circ"), so
 * "circe*" alone finds everything but Circe. A last word of a letter or two
 * begins so many that it would take too long, so it's left for ranking.
 */
export function bookTerms(typed: string) {
  const all = words(typed);
  const [before, last] = [all.slice(0, -1), all.at(-1) ?? ""];
  if (last.length >= 3) return `(${[...before, `(${last} OR ${last}*)`].join(" ")})`;
  return `(${(before.length ? before : all).join(" ")})`;
}

/** Books about a book, which carry its title and its author's name. */
const ABOUT_A_BOOK =
  /\b(summary|study guide|workbook|analysis|sparknotes|cliffsnotes|classicnotes|gradesaver|conversation starters|resumen de)\b/i;

const cover = (id: number | undefined, size: "M" | "L") =>
  id && id > 0 ? `https://covers.openlibrary.org/b/id/${id}-${size}.jpg` : null;

/** Written in letters other than ours: "海辺のカフカ", but not "1984". */
const FOREIGN = /^\P{L}*(?!\p{Script=Latin})\p{L}/u;

function timesOf(all: string[]) {
  const times = new Map<string, number>();
  for (const one of all) times.set(one, (times.get(one) ?? 0) + 1);
  return (one: string) => times.get(one) ?? 0;
}

/**
 * Of the many ways one name is written, listed in no order: the one whose
 * words are used most, in the order they're mostly put.
 */
export function usualName(names: string[]): string | undefined {
  // "Tolstoï, Léon" is Leon Tolstoi, and -ski, -skii and -skij are -sky in English.
  const written = names.map((name) =>
    name
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/^([^,]+), *([^,]+)$/, "$2 $1"),
  );
  const spelled = (name: string) =>
    words(name).map((word) => word.replace(/sk(i|ii|ij|iy)$/, "sky"));
  const uses = timesOf(written.flatMap((name) => [...new Set(spelled(name))]));
  const asWhole = timesOf(written.map((name) => spelled(name).join(" ")));
  const scores = (name: string) => {
    const used = Math.min(...spelled(name).map(uses));
    return [
      // A first and a last name say more than the last alone.
      used + (name.includes(" ") && used > 1 ? 1000 : 0),
      asWhole(spelled(name).join(" ")),
      name.endsWith("sky") ? 1 : 0,
      name.length,
    ];
  };
  return written
    .filter((name) => /^[A-Z][a-z]+( [A-Z][a-z]+){0,2}$/.test(name))
    .filter((name) => new Set(words(name)).size === words(name).length)
    .map((name) => ({ name, scores: scores(name) }))
    .sort(
      (a, b) =>
        b.scores.map((score, at) => score - a.scores[at]).find((by) => by !== 0) ??
        a.name.localeCompare(b.name),
    )[0]?.name;
}

/**
 * Whether it's another name of one person. Also listed as such are everyone who
 * reads an audiobook, and "Heidegger 1919-1929. Colloque (1994 Paris, France)".
 */
const isOneName = (name: string) =>
  !/\([^)]*\p{L}[^)]*\)/u.test(name) && name.replace(/[\d\s.,-]+$/, "").split(",").length <= 2;

/** Its authors, in letters that can be read here: 村上春樹 is also Haruki Murakami. */
function authorsOf({ author_name: names = [], author_alternative_name: others = [] }: Doc) {
  const [first, ...rest] = names;
  if (!first || !FOREIGN.test(first)) return names;
  // "孙武 (Sun Tzu)"
  const known = /\(([^)]*\p{Script=Latin}[^)]*)\)/u.exec(first)?.[1] ?? usualName(others) ?? first;
  // The same person may be listed once in each script.
  return [...new Set([known, ...rest.filter((name) => !FOREIGN.test(name))])];
}

const SMALL_WORD = /^(a|an|and|as|at|by|for|from|in|of|on|or|the|to|with)$/;

/** Some editions are listed without a single capital. */
const withCapitals = (title: string) =>
  title !== title.toLowerCase()
    ? title
    : title.replace(/\p{L}[\p{L}\p{M}'’]*/gu, (word, at: number) =>
        at && SMALL_WORD.test(word) ? word : word[0].toUpperCase() + word.slice(1),
      );

/** What to call a book, and the edition that calls it that, if it isn't its own title. */
interface Naming {
  title: string;
  edition?: NonNullable<NonNullable<Doc["editions"]>["docs"]>[number];
}

/**
 * The title it's looked for by. A book is listed under its first one, so The
 * Alchemist is O Alquimista there: the edition that fits says the other.
 */
function titleTyped(typed: string, doc: Doc): Naming {
  const edition = doc.editions?.docs?.[0];
  if (!edition) return { title: doc.title };
  const fits = (title: string) => typedMatch(typed, title);
  // "El Principito / The Little Prince" is two titles.
  const [title] = [edition.title, ...edition.title.split(/\s+[/=]\s+/)].toSorted(
    (a, b) => fits(b) - fits(a),
  );
  return fits(title) > fits(doc.title)
    ? { title: withCapitals(title), edition }
    : { title: doc.title };
}

const ENGLISH = /\b(the|and|of|with|from|for|my|her|his|there|who|what|when)\b/i;

/** Its title in English: its own if that's English already, or its English edition's. */
function titleInEnglish(doc: Doc): Naming {
  const edition = doc.editions?.docs?.[0];
  if (!edition || (!FOREIGN.test(doc.title) && ENGLISH.test(doc.title)))
    return { title: doc.title };
  const translated = words(edition.title);
  return words(doc.title).every((word) => translated.includes(word))
    ? { title: doc.title }
    : { title: withCapitals(edition.title), edition };
}

/** On this many shelves, a book is well known. */
const WELL_KNOWN = 100;

interface Book extends FoundItem {
  /** Its first author, and everyone it's by, under all their names. */
  author: string;
  names: string;
  readers: number;
}

function asBook(doc: Doc, nameOf: (doc: Doc) => Naming, typed = ""): Book {
  const listed = doc.author_name ?? [];
  const names = [...listed, ...(doc.author_alternative_name ?? []).filter(isOneName)].join(" ");
  const authors = authorsOf(doc);
  // The other names aren't said to be whose, so only a lone author gets them all.
  const author = listed.length > 1 ? `${listed[0]} ${authors[0]}` : names;
  // An edition with the author's name in its title only seems to fit it.
  const { title, edition } =
    typed && typedMatch(typed, "", author) ? { title: doc.title } : nameOf(doc);
  const work = doc.key.replace("/works/", "");
  // One word begins titles in any language: "paris" hardly means A Tale of Two
  // Cities, which is Paris et Londres en 1793 in French.
  const byChance =
    edition?.language &&
    !edition.language.includes("eng") &&
    words(typed).length === 1 &&
    typedMatch(typed, title) < 4;
  const readers = byChance ? 0 : (doc.readinglog_count ?? 0);
  return {
    ref: edition ? `${work}/${edition.key.replace("/books/", "")}` : work,
    title,
    subtitle:
      [authors.slice(0, 2).join(", "), doc.first_publish_year].filter(Boolean).join(" · ") || null,
    imageUrl: cover(edition?.cover_i, "M") ?? cover(doc.cover_i, "M"),
    known: between(readers, 10, 3000),
    author,
    names,
    readers,
  };
}

/**
 * How well a book answers what's typed. What someone wrote comes before
 * little-known books named after them: "sun tzu" means The Art of War.
 */
function fit(typed: string, { title, author, names, readers }: Book) {
  const known = Math.min(1, readers / WELL_KNOWN);
  const named = typedMatch(typed, title);
  const byTitle = named >= 3 && known < 1 ? named / 2 + 0.75 : named;
  if (typedMatch(typed, "", author)) return Math.max(byTitle, 2 + known);
  return byTitle || (typedMatch(typed, title, names) ? 1 : 0);
}

/** What fits best first; of those, what most people read. Every book is listed once. */
function rank(typed: string, docs: Doc[]) {
  const seen = new Set<string>();
  const isNew = (key: string) => !seen.has(key) && Boolean(seen.add(key));
  const wanted = (title: string) => ABOUT_A_BOOK.test(typed) || !ABOUT_A_BOOK.test(title);
  return docs
    .toSorted((a, b) => (b.readinglog_count ?? 0) - (a.readinglog_count ?? 0))
    .filter(({ key, title }) => isNew(key) && wanted(title))
    .map((doc) => asBook(doc, (it) => titleTyped(typed, it), typed))
    .filter(
      ({ title, subtitle }) =>
        wanted(title) &&
        isNew(`${words(title).join(" ")} by ${words(subtitle?.split(" · ")[0] ?? "").toSorted()}`),
    )
    .map((book) => ({ book, fits: fit(typed, book) }))
    .filter(({ fits }) => fits > 0)
    .sort((a, b) => b.fits - a.fits)
    .map(({ book }) => book);
}

/** An author's books by their English titles, wherever they have one. */
async function inEnglish(typed: string, books: Book[], get: GetJson) {
  const theirs = FOREIGN.test(typed) ? [] : books.filter(({ title }) => !typedMatch(typed, title));
  if (!theirs.length) return books;
  const keys = theirs.map(({ ref }) => `"/works/${ref.split("/")[0]}"`).join(" OR ");
  const wanted = `key:(${keys}) AND language:eng`;
  const docs = await find(get, wanted, theirs.length, WITH_EDITION).catch(() => []);
  const named = new Map(docs.map((doc) => [doc.key, asBook(doc, titleInEnglish)]));
  return books.map((book) =>
    theirs.includes(book) ? (named.get(`/works/${book.ref.split("/")[0]}`) ?? book) : book,
  );
}

const MAX_FOUND = 8;
/** Once a well-known book fits, translations are only waited for this long. */
const PATIENCE_MS = 1200;
/** An author's books are shown by their first titles if English ones take longer. */
const NICETY_MS = 1500;
/** On this many shelves, a book of exactly the typed title is what's meant. */
const SURELY_MEANT = 500;

const pause = (ms: number) => new Promise<null>((done) => setTimeout(done, ms, null));

/** A note on a book or an edition, written in one of two ways. */
type Note = string | { value?: string };

interface Edition {
  title?: string;
  description?: Note;
  languages?: { key: string }[];
  covers?: number[];
  publishers?: string[];
  isbn_13?: string[];
  isbn_10?: string[];
  number_of_pages?: number;
}

const textOf = (note: Note | undefined) =>
  plainNotes((typeof note === "string" ? note : note?.value) ?? "");

export const openLibrary: LookupSource = {
  async search(query, get) {
    if (!words(query).length) return [];
    const terms = bookTerms(query);
    const byAuthor = `author_name:${terms} OR author_alternative_name:${terms}`;
    // By its own title, which is quick, and by that of any edition, which is
    // slower and finds translations.
    const own = find(get, `work_title:${terms} OR ${byAuthor}`, 24, LISTED);
    const translated = find(get, `title:${terms} OR ${byAuthor}`, 5, WITH_EDITION).catch(
      () => null,
    );
    const first = await own.catch(() => []);
    let books = rank(query, first);
    const [best] = books;
    const match = best ? typedMatch(query, best.title) : 0;
    const wait = match < 3 || best.readers < WELL_KNOWN;
    const more =
      match === 4 && best.readers >= SURELY_MEANT
        ? null
        : await (wait ? translated : Promise.race([translated, pause(PATIENCE_MS)]));
    if (more) books = rank(query, [...more, ...first]);
    // Neither answered: the first one knows why.
    else if (!first.length) await own;
    // A title and its author together: "circe miller".
    if (!books.length && words(query).length > 1) {
      books = rank(query, await find(get, terms, MAX_FOUND, WITH_EDITION));
    }
    books = books.slice(0, MAX_FOUND);
    // A well-known title was typed; the rest is by an author of that name.
    const found = wait
      ? await Promise.race([inEnglish(query, books, get), pause(NICETY_MS).then(() => books)])
      : books;
    return found.map(({ ref, title, subtitle, imageUrl, known }) => ({
      ref,
      title,
      subtitle,
      imageUrl,
      known,
    }));
  },

  async read(ref, get) {
    const [work, chosen] = ref.split("/");
    const [[doc], about] = await Promise.all([
      find(get, `key:/works/${work}`, 1, IN_FULL),
      get<{ description?: Note }>(`${SITE}/works/${work}.json`).catch(() => null),
    ]);
    if (!doc) return null;
    // Publisher, ISBN and pages belong to one edition: the chosen one, or the
    // one whose cover is shown.
    const key = chosen ?? doc.cover_edition_key ?? "";
    const edition = /^OL\d+M$/.test(key)
      ? await get<Edition>(`${SITE}/books/${key}.json`).catch(() => null)
      : null;
    const pages = edition?.number_of_pages ?? doc.number_of_pages_median;
    const isbn = edition?.isbn_13?.[0] ?? edition?.isbn_10?.[0];
    const genres = bookGenres(doc.subject ?? []);
    const authors = authorsOf(doc).slice(0, 3);
    const details: Record<string, string> = {};
    if (authors.length) details.author = authors.join(", ");
    if (genres.length) details.genre = genres.join(", ");
    if (edition?.publishers?.[0]) details.publisher = edition.publishers[0];
    if (doc.first_publish_year) details.year = String(doc.first_publish_year);
    if (pages) details.pages = String(pages);
    if (isbn) details.isbn = isbn;
    const inEnglishThen = chosen && edition?.languages?.some(({ key }) => key.endsWith("/eng"));
    // A translated book may still be described in its first language.
    const description =
      [...(chosen ? [textOf(edition?.description)] : []), textOf(about?.description)].find(
        (text) => text && !(inEnglishThen && isForeign(text)),
      ) ?? "";
    return {
      title: (chosen && edition?.title && withCapitals(edition.title)) || doc.title,
      description: shorten(description, 800) || null,
      details,
      imageUrl: (chosen && cover(edition?.covers?.[0], "L")) || cover(doc.cover_i, "L"),
      url: `${SITE}${doc.key}`,
      source: "Open Library",
    };
  },
};
