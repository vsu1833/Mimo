import { describe, expect, it } from "vitest";
import { composeSections, type Candidate, type SectionId } from "./sections";

let next = 0;
function candidate(section: SectionId, values: Partial<Candidate> = {}): Candidate {
  const n = next++;
  return {
    section,
    id: `id-${n}`,
    type: ["book", "movie", "place", "recipe", "game"][n % 5],
    author: `author-${n}`,
    titleKey: `title-${n}`,
    followed: false,
    ...values,
  };
}
const many = (count: number, make: (index: number) => Candidate) =>
  Array.from({ length: count }, (_, index) => make(index));
const inSection = (from: Candidate, section: SectionId): Candidate => ({ ...from, section });

describe("composeSections", () => {
  it("never shows a recommendation twice on the page", () => {
    const shared = many(30, () => candidate("trending"));
    const sections = composeSections([
      ...shared,
      ...shared.map((entry) => inSection(entry, "popular")),
      ...shared.map((entry) => inSection(entry, "for_you")),
      ...shared.map((entry) => inSection(entry, "recent")),
    ]);
    const ids = Object.values(sections).flat();
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of Object.values(sections)) expect(section.length).toBeGreaterThan(0);
  });

  it("never shows the same thing twice in a section, whoever shared it", () => {
    const copies = many(6, () => candidate("for_you", { type: "place", titleKey: "cafe-lumen" }));
    const others = many(3, () => candidate("for_you"));
    const { for_you } = composeSections([...copies, ...others]);
    expect(for_you).toEqual([copies[0].id, ...others.map((entry) => entry.id)]);
  });

  it("keeps the ranking", () => {
    const entries = many(8, () => candidate("trending"));
    expect(composeSections(entries).trending).toEqual(entries.map((entry) => entry.id));
  });

  it("leaves out trending and popular without enough real activity", () => {
    const few = [candidate("trending"), candidate("trending"), candidate("popular")];
    const { trending, popular, for_you } = composeSections([
      ...few,
      ...few.map((entry) => inSection(entry, "for_you")),
    ]);
    expect(trending).toEqual([]);
    expect(popular).toEqual([]);
    // What they had is still available to other sections.
    expect(for_you).toHaveLength(3);
  });

  it("mixes types, authors and people not followed yet", () => {
    const { for_you } = composeSections([
      ...many(12, () => candidate("for_you", { type: "book", author: "prolific", followed: true })),
      ...many(8, () => candidate("for_you", { followed: true })),
      ...many(12, () => candidate("for_you")),
    ]);
    expect(for_you).toHaveLength(10);
    const chosen = new Set(for_you);
    // Ids are handed out in order: the first dozen are the prolific author's.
    const base = Number(for_you[0].slice(3));
    const prolific = [...chosen].filter((id) => Number(id.slice(3)) < base + 12);
    const followed = [...chosen].filter((id) => Number(id.slice(3)) < base + 20);
    expect(prolific).toHaveLength(2);
    expect(followed).toHaveLength(5);
  });

  it("relaxes the mix rather than showing a short section", () => {
    const entries = many(7, () => candidate("for_you", { type: "book", author: "only-one" }));
    expect(composeSections(entries).for_you).toHaveLength(7);
  });

  it("copes with nothing at all", () => {
    expect(composeSections([])).toEqual({ for_you: [], trending: [], popular: [], recent: [] });
  });
});
