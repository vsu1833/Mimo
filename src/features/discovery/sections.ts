/**
 * Lays out Explore's front page. The database ranks candidates for each
 * section; this picks from them so that nothing appears twice on the page, no
 * one person or kind of thing takes over a section, and a section only shows
 * when there's enough real activity behind it.
 */

export const SECTION_IDS = ["for_you", "trending", "popular", "recent"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export interface Candidate {
  section: string;
  id: string;
  type: string;
  author: string;
  /** Folded title, so copies of the same thing can be told apart. */
  titleKey: string;
  /** The viewer follows its author. */
  followed: boolean;
}

export type Sections = Record<SectionId, string[]>;

interface Rule {
  size: number;
  /** Fewer than this and the section is left out. */
  min: number;
  perAuthor: number;
  perType: number;
}

const RULES: Record<SectionId, Rule> = {
  for_you: { size: 10, min: 1, perAuthor: 2, perType: 4 },
  // One or two likes in a month isn't a trend.
  trending: { size: 8, min: 3, perAuthor: 2, perType: 4 },
  popular: { size: 5, min: 2, perAuthor: 1, perType: 2 },
  recent: { size: 10, min: 1, perAuthor: 3, perType: 10 },
};

/** At most this share of "For you" comes from people already followed. */
const FOLLOWED_SHARE = 0.5;

const thing = (candidate: Candidate) => `${candidate.type}:${candidate.titleKey}`;

/**
 * Picks up to `rule.size`, keeping the ranking. Limits on authors, types and
 * people already followed are preferences: they're relaxed when the section
 * would otherwise stay short. Never the same thing twice.
 */
function pick(
  candidates: Candidate[],
  rule: Rule,
  used: ReadonlySet<string>,
  maxFollowed = Infinity,
) {
  const chosen = new Set<string>();
  const things = new Set<string>();
  const authors = new Map<string, number>();
  const types = new Map<string, number>();
  let followed = 0;

  for (const strict of [true, false]) {
    for (const candidate of candidates) {
      if (chosen.size >= rule.size) break;
      if (used.has(candidate.id) || chosen.has(candidate.id) || things.has(thing(candidate))) {
        continue;
      }
      if (
        strict &&
        ((authors.get(candidate.author) ?? 0) >= rule.perAuthor ||
          (types.get(candidate.type) ?? 0) >= rule.perType ||
          (candidate.followed && followed >= maxFollowed))
      ) {
        continue;
      }
      chosen.add(candidate.id);
      things.add(thing(candidate));
      authors.set(candidate.author, (authors.get(candidate.author) ?? 0) + 1);
      types.set(candidate.type, (types.get(candidate.type) ?? 0) + 1);
      if (candidate.followed) followed += 1;
    }
  }
  return candidates.filter((candidate) => chosen.has(candidate.id)).map(({ id }) => id);
}

/**
 * Chooses what each section shows. Trending and popular are settled first:
 * their evidence is scarce, while "For you" and "recent" have plenty to choose
 * from.
 */
export function composeSections(candidates: Candidate[]): Sections {
  const sections: Sections = { for_you: [], trending: [], popular: [], recent: [] };
  const used = new Set<string>();
  for (const id of ["trending", "popular", "for_you", "recent"] as const) {
    const rule = RULES[id];
    const picked = pick(
      candidates.filter((candidate) => candidate.section === id),
      rule,
      used,
      id === "for_you" ? Math.ceil(rule.size * FOLLOWED_SHARE) : undefined,
    );
    if (picked.length < rule.min) continue;
    sections[id] = picked;
    for (const chosen of picked) used.add(chosen);
  }
  return sections;
}
