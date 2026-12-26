/** Pure word matching for searches: no requests are made here. */

/** Lower case without accents, so that "tiramisu" finds "Tiramisù". */
export const fold = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** Whether a name contains what's been typed, wherever it is. */
export const nameHas = (name: string, typed: string) => fold(name).includes(fold(typed.trim()));

/** Lower-case words without accents or apostrophes: "Eater's Café" → eaters, cafe. */
export function words(text: string) {
  return fold(text)
    .replace(/['’`´]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

export const singular = (word: string) => (word.length > 3 ? word.replace(/s$/, "") : word);

/** "colloseum" → "coloseum": which letters are doubled is easily mixed up. */
const undoubled = (word: string) => word.replace(/(.)\1/g, "$1");

/** Whether one slip tells two words apart: a letter, two that changed places, or a doubled one. */
export function oneApart(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j])
    j += 1;
  const apart = Math.max(a.length, b.length) - i - j;
  const swapped = a.length === b.length && a[i] === b[i + 1] && a[i + 1] === b[i];
  return apart <= 1 || (apart === 2 && swapped) || undoubled(a) === undoubled(b);
}

const ARTICLE = /^(the|an?)$/;

const withoutArticle = (list: string[]) =>
  list.length > 1 && ARTICLE.test(list[0]) ? list.slice(1) : list;

/**
 * How well a title answers what has been typed so far. The last word may still
 * be unfinished.
 * - 4: it is the title
 * - 3: the title begins with it ("the godf", or "godf" for The Godfather)
 * - 2: every word is in the title, or every word is in `other` (its author)
 * - 1: every word is there, counting both, or forgiving a typo
 * - 0: something typed isn't there at all
 */
export function typedMatch(typed: string, title: string, other = ""): 0 | 1 | 2 | 3 | 4 {
  const wanted = words(typed);
  if (!wanted.length) return 0;
  const inTitle = words(title);
  const [said, named] = [wanted.join(""), inTitle.join("")];
  if (said === named) return 4;
  const shortened = withoutArticle(inTitle).join("");
  if (withoutArticle(wanted).join("") === shortened) return 4;
  if (said.length > 1 && (named.startsWith(said) || shortened.startsWith(said))) return 3;

  const last = wanted.length - 1;
  const has = (list: string[], word: string, at: number) =>
    list.some(
      (candidate) =>
        singular(candidate) === singular(word) ||
        ((at === last || word.length >= 3) && candidate.startsWith(word)),
    );
  const elsewhere = words(other);
  if (wanted.every((word, at) => has(inTitle, word, at))) return 2;
  if (wanted.every((word, at) => has(elsewhere, word, at))) return 2;
  const nearly = (word: string, at: number) =>
    word.length >= 5 &&
    inTitle.some(
      (candidate) =>
        oneApart(word, candidate) ||
        (at === last && oneApart(word, candidate.slice(0, word.length))),
    );
  return wanted.every(
    (word, at) => has(inTitle, word, at) || has(elsewhere, word, at) || nearly(word, at),
  )
    ? 1
    : 0;
}

/**
 * What answers the typed words, best first. Equally good ones stay in the
 * order they came in, which is the source's own idea of what is best known.
 */
export function bestMatches<T>(
  typed: string,
  items: T[],
  textOf: (item: T) => { title: string; other?: string | null },
): T[] {
  return items
    .map((item) => {
      const { title, other } = textOf(item);
      return { item, match: typedMatch(typed, title, other ?? "") };
    })
    .filter(({ match }) => match > 0)
    .sort((a, b) => b.match - a.match)
    .map(({ item }) => item);
}
