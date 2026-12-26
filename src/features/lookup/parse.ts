import { decodeEntities, htmlToText } from "@/features/enrichment/html";

/** Pure reading of what the sources send: no requests are made here. */

/** Links and bold text leave gaps around them. */
const withoutGaps = (text: string) =>
  text.replace(/ ([,.;:!?)]|['’]s\b)/g, "$1").replace(/(\() /g, "$1");

/** One line of plain text from HTML. */
export const plain = (html: string | null | undefined) =>
  withoutGaps(htmlToText(html ?? "").replace(/\s+/g, " ")).trim();

const EMPHASIS = /(\*{1,3}|\b_{1,3})(?=\S)([^\n]*?\S)\1/g;

/** What librarians wrote about a book, without its formatting and their own notes. */
export const plainNotes = (text: string) =>
  (/<(p|br|i|b|em|strong|a|div|span)\b/i.test(text) ? withoutGaps(htmlToText(text)) : text)
    .replace(/\r/g, "")
    // What follows a rule or "Source" is about their records.
    .split(/\n\s*-{3,}|\n\s*\(?\[?source/i)[0]
    // "From [wikipedia](https://…):"
    .replace(/^\s*from \[[^\]]*\]\([^)]*\):?/i, "")
    // [words](address) and [words][1], whose addresses are listed below them.
    .replace(/\[([^\]]*)\](?:\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\])/g, "$1")
    .replace(/^ *\[[^\]]+\]: *\S+.*$/gm, "")
    // Twice: a title in italics is often inside a sentence in bold.
    .replace(EMPHASIS, "$2")
    .replace(EMPHASIS, "$2")
    .replace(/^ {0,3}(?:#{1,6}|>) */gm, "")
    .replace(/\\([^\w\s])/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const count = (text: string, some: RegExp) => text.match(some)?.length ?? 0;

/** Whether a text is in another language, going by its smallest words. */
export const isForeign = (text: string) =>
  count(
    text,
    /(?<!\p{L})(le|la|les|des|du|une|est|dans|qui|el|los|las|una|del|por|der|die|das|und|ist|ein|het|een|van|il|che|di|uma|não|em)(?!\p{L})/giu,
  ) > count(text, /\b(the|and|of|is|in|to|was|with|his|her|for|by|who|that|a)\b/gi);

/** Ends long text at a sentence rather than mid-word. */
export function shorten(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > max / 2 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export function runtimeLabel(minutes: number | null | undefined) {
  if (!minutes || !Number.isFinite(minutes) || minutes < 1) return null;
  const whole = Math.round(minutes);
  const parts = [Math.floor(whole / 60), whole % 60];
  return [parts[0] ? `${parts[0]} hr` : "", parts[1] ? `${parts[1]} min` : ""]
    .filter(Boolean)
    .join(" ");
}

/** Where `value` is between two amounts of very different size: 0 at the lower, 1 at the upper. */
export const between = (value: number, lower: number, upper: number) =>
  value > lower ? Math.min(1, Math.log(value / lower) / Math.log(upper / lower)) : 0;

const capitalized = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/** "science fiction film" → "Science fiction"; "" for what isn't a genre. */
export function genreLabel(label: string) {
  if (/\b(films?|games?) (with|based|about|set)\b/i.test(label)) return "";
  return capitalized(label.replace(/\s*\b(films?|movies?|video games?|games?)$/i, "").trim());
}

const PLATFORMS: Record<string, string> = {
  "Microsoft Windows": "PC",
  Windows: "PC",
  macOS: "Mac",
  "Mac OS X": "Mac",
  "Xbox Series X and Series S": "Xbox Series X|S",
  "Xbox Series X/S": "Xbox Series X|S",
};

/** Platform names as the app's own list writes them. */
export const platformLabel = (label: string) => (PLATFORMS[label] ?? label).replace(/,/g, "");

/** "Inception (2010 film)" → "Inception" */
export const withoutNote = (title: string) => title.replace(/\s*\([^()]*\)$/, "").trim() || title;

/** "God of War (2018 video game)" → "2018 video game" */
export const noteOf = (title: string) => /\(([^()]*)\)$/.exec(title)?.[1] ?? "";

/** From here on, a description is about who made something, or what it's about. */
const ABOUT_IT =
  /\s(directed|written|produced|developed|published|released|created|based|by|from|about|starring|featuring|following|in|on|at|for|of|to|with|set|where|that|which)\b.*$/i;
/** Around the work: what came of it, and the people and companies in the business. */
const NOT_THE_WORK =
  /\b(soundtrack|album|song|single|score|music|character|franchise|series|trilogy|(?<!visual )novel|book|comic|manga|musical|play|award|ceremony|accolades|filmography|adaptations|production|festival|convention|tournament|association|company|studio|label|developer|publisher|distributor|retailer|magazine|website|community|service|media|actor|actress|composer|director|producer|(screen)?writer|editor|cinematographer|critic|journalist|designer|programmer|artist|executive|genre|list|sequence|group|suite|commercial)s?$/i;
/** "Films by Peter Jackson" are a series, which has pages for each of its films. */
const ANOTHER_KIND = { movie: /\b(films|movies|games?)$/i, game: /\b(films?|movies?)$/i };
const THE_WORK = {
  movie: /\b(film|movie|documentary|mockumentary|biopic)$/i,
  game: /\b((video|computer|mobile|board|card|arcade|role-?playing|puzzle|browser|online|action|adventure|strategy|fighting|racing|platform|shooter|simulation|party) games?|visual novel)( expansion( pack)?)?$/i,
};

/** Whether a few words say it is a film (or a game); null if they don't tell. */
function says(type: "movie" | "game", text: string) {
  // The last word is what it is: "2019 DC Comics superhero film", "Film series".
  const kind = text
    .replace(/\s*\([^()]*\)/g, "")
    .replace(ABOUT_IT, "")
    .replace(/[\s,\d–-]+$/, "");
  if (NOT_THE_WORK.test(kind) || ANOTHER_KIND[type].test(kind)) return false;
  return THE_WORK[type].test(kind) || null;
}

/**
 * Whether a Wikipedia page is about a film (or a game) itself. Many aren't
 * described as one ("Biopic directed by…", "First-person shooter"), so where
 * it doesn't say, `listed` decides: whether it has the facts box of one.
 */
export const isWork = (
  type: "movie" | "game",
  page: { title: string; description?: string | null },
  listed: boolean,
) => says(type, noteOf(page.title)) ?? says(type, page.description ?? "") ?? listed;

const GENRES: [RegExp, string][] = [
  [/science[- ]fiction|sci-fi/, "Science fiction"],
  [/fantasy/, "Fantasy"],
  [/myster(y|ies)|detective/, "Mystery"],
  [/thriller|suspense/, "Thriller"],
  [/romance|love stories/, "Romance"],
  [/horror|ghost stories/, "Horror"],
  [/historical fiction|fiction, historical/, "Historical fiction"],
  [/biograph|autobiograph|memoir/, "Biography"],
  [/self-help|self-actualization|personal growth/, "Self-help"],
  [/graphic novels|comic books|manga/, "Graphic novel"],
  [/poetry|poems/, "Poetry"],
  [/cooking|cookbooks/, "Cooking"],
  [/philosophy/, "Philosophy"],
  [/psychology/, "Psychology"],
  [/business|economics|management/, "Business"],
  [/young adult/, "Young adult"],
  [/humou?r|comedy/, "Humor"],
  [/adventure/, "Adventure"],
  [/classic/, "Classic"],
  [/^history|, history/, "History"],
];

/** A few genres out of a library's many subject headings, most given first. */
export function bookGenres(subjects: string[]) {
  const counts = new Map<string, number>();
  for (const subject of subjects) {
    const text = subject.toLowerCase();
    if (text.includes("=")) continue;
    for (const [pattern, genre] of GENRES) {
      if (pattern.test(text)) counts.set(genre, (counts.get(genre) ?? 0) + 1);
    }
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([genre]) => genre);
}

export interface CookbookRecipe {
  description: string | null;
  servings: string | null;
  totalTime: string | null;
  cuisine: string | null;
  ingredients: string[];
  instructions: string[];
}

const items = (html: string) =>
  [...html.matchAll(/<li\b[^>]*>([\s\S]*?)(?=<li\b|<\/li>|<\/[ou]l>)/g)]
    .map((match) => plain(match[1]))
    .filter(Boolean);

const paragraphs = (html: string) =>
  [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((match) => plain(match[1])).filter(Boolean);

/** Ingredient tables list the amount and the ingredient in columns. */
const rows = (html: string) =>
  [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((row) => [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((m) => plain(m[1])))
    .map((cells) => cells.filter(Boolean).join(" "))
    .filter(Boolean);

/** Reads a recipe out of a Wikibooks Cookbook page. */
export function readCookbookPage(html: string): CookbookRecipe {
  const page = html
    .replace(/<style\b[\s\S]*?<\/style>/g, "")
    .replace(/<span class="mw-editsection"[\s\S]*?<\/span><\/span>/g, "")
    .replace(/<sup\b[^>]*class="[^"]*reference[\s\S]*?<\/sup>/g, "");
  const facts = new Map(
    [...page.matchAll(/<th scope="row"[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/g)].map(
      (match) => [plain(match[1]).toLowerCase(), plain(match[2])] as const,
    ),
  );
  // The page's sections, each with everything up to the next main heading.
  const [intro, ...parts] = page.split(/<h2\b[^>]*>/);
  const sections = parts.map((part) => {
    const end = part.indexOf("</h2>");
    return { heading: plain(part.slice(0, end)).toLowerCase(), body: part.slice(end + 5) };
  });
  const under = (heading: RegExp) =>
    sections
      .filter((section) => heading.test(section.heading))
      .map((section) => section.body)
      .join("");
  const ingredients = under(/ingredient/);
  const steps = under(/procedure|direction|instruction|method|preparation|steps/);
  const listed = items(ingredients);
  const instructions = items(steps);
  return {
    description:
      paragraphs(intro.replace(/<table\b[\s\S]*?<\/table>/g, "")).find(
        (text) => text.length > 40 && !text.includes("|"),
      ) ?? null,
    servings: facts.get("servings") ?? facts.get("yield") ?? null,
    totalTime: facts.get("time") ?? null,
    cuisine: decodeEntities(page.match(/title="Cookbook:Cuisine of ([^"]+)"/)?.[1] ?? "") || null,
    ingredients: listed.length ? listed : rows(ingredients),
    instructions: instructions.length ? instructions : paragraphs(steps),
  };
}
