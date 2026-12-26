import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PublicRecommendation } from "@/features/publishing/types";
import { GuideCard } from "./components/guide-card";
import { GuideView } from "./components/guide-view";
import {
  addEntry,
  addSection,
  draftFrom,
  groupEntries,
  moveEntry,
  moveEntryToSection,
  moveSection,
  removeEntry,
  removeSection,
  replaceEntry,
  sameDraft,
  setEntryNote,
  toSaveInput,
  updateSection,
  visibleEntries,
  type GuideDraft,
} from "./draft";
import {
  GUIDE_ENTRIES_MAX,
  GUIDE_NOTE_MAX,
  GUIDE_TITLE_MAX,
  guideSlugSchema,
  saveGuideSchema,
} from "./schema";
import {
  guideImage,
  toGuideEntry,
  toGuideSource,
  toGuideSummary,
  toOwnGuideSummary,
  type OwnGuide,
} from "./types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, prefetch: () => {} }),
}));
vi.mock("@/lib/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "http://localhost:3001" },
  getSupabaseConfig: () => ({ url: "http://127.0.0.1:54321", publishableKey: "test" }),
}));

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function rec(n: number, values: Partial<PublicRecommendation> = {}): PublicRecommendation {
  return {
    id: uuid(n),
    type: "place",
    title: `Café ${n}`,
    caption: null,
    description: null,
    rating: null,
    experience: null,
    sourceUrl: null,
    source: null,
    details: {},
    publishedAt: "2026-12-01T10:00:00Z",
    cover: null,
    author: { username: "mira", displayName: "Mira Sol", avatarUrl: null },
    featuredPosition: null,
    likes: 0,
    comments: 0,
    ...values,
  };
}

const empty: GuideDraft = { title: "Cafés", description: "", sections: [], entries: [] };
const S1 = uuid(101);
const S2 = uuid(102);
const E = (n: number) => uuid(200 + n);

/** Entries 1–2 outside sections, 3–4 in the first, 5 in the second. */
function sample(): GuideDraft {
  let draft = addSection(addSection(empty, S1), S2);
  draft = updateSection(updateSection(draft, S1, { title: "Breakfast" }), S2, { title: "Late" });
  for (const [n, section] of [
    [1, null],
    [3, S1],
    [2, null],
    [5, S2],
    [4, S1],
  ] as const) {
    draft = addEntry(draft, rec(n), E(n), section);
  }
  return draft;
}

const order = (draft: GuideDraft) =>
  groupEntries(draft.sections, draft.entries).map((group) =>
    group.entries.map((entry) => Number(entry.id.slice(-3)) - 200),
  );

describe("editing a draft", () => {
  it("groups entries in reading order, unsectioned first", () => {
    expect(order(sample())).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("adds a recommendation once", () => {
    const draft = sample();
    expect(addEntry(draft, rec(3), E(9))).toBe(draft);
    expect(order(addEntry(draft, rec(6), E(6), S2))).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
    ]);
  });

  it("moves entries within their section only", () => {
    const draft = sample();
    expect(order(moveEntry(draft, E(4), -1))).toEqual([[1, 2], [4, 3], [5]]);
    expect(order(moveEntry(draft, E(1), 1))).toEqual([[2, 1], [3, 4], [5]]);
    expect(moveEntry(draft, E(3), -1)).toBe(draft);
    expect(moveEntry(draft, E(5), 1)).toBe(draft);
  });

  it("moves entries between sections, to the end", () => {
    expect(order(moveEntryToSection(sample(), E(1), S1))).toEqual([[2], [3, 4, 1], [5]]);
    expect(order(moveEntryToSection(sample(), E(5), null))).toEqual([[1, 2, 5], [3, 4], []]);
  });

  it("reorders sections with their entries", () => {
    const draft = moveSection(sample(), S2, -1);
    expect(draft.sections.map((section) => section.title)).toEqual(["Late", "Breakfast"]);
    expect(order(draft)).toEqual([[1, 2], [5], [3, 4]]);
    expect(moveSection(draft, S2, -1)).toBe(draft);
  });

  it("keeps the recommendations of a deleted section", () => {
    const draft = removeSection(sample(), S1);
    expect(draft.sections).toHaveLength(1);
    expect(order(draft)).toEqual([[1, 3, 2, 4], [5]]);
  });

  it("removes entries, and replaces one in place as a new entry", () => {
    expect(order(removeEntry(sample(), E(3)))).toEqual([[1, 2], [4], [5]]);
    const noted = setEntryNote(sample(), E(3), "Go early");
    const draft = replaceEntry(noted, E(3), rec(7), E(7));
    expect(order(draft)).toEqual([[1, 2], [7, 4], [5]]);
    expect(draft.entries.find((entry) => entry.id === E(7))?.note).toBe("Go early");
    // Already in the guide: nothing happens.
    expect(replaceEntry(noted, E(3), rec(4), E(8))).toBe(noted);
  });

  it("sends entries in reading order, by reference only", () => {
    const input = toSaveInput(setEntryNote(sample(), E(4), "Try the toast"), 3);
    expect(input.revision).toBe(3);
    expect(input.entries.map((entry) => entry.publicationId)).toEqual([1, 2, 3, 4, 5].map(uuid));
    expect(input.entries[3]).toEqual({
      id: E(4),
      publicationId: uuid(4),
      sectionId: S1,
      note: "Try the toast",
    });
    expect(JSON.stringify(input)).not.toContain("Mira");
    expect(saveGuideSchema.safeParse(input).success).toBe(true);
  });

  it("knows whether anything changed", () => {
    const draft = sample();
    expect(sameDraft(draft, sample())).toBe(true);
    expect(sameDraft(draft, moveEntry(draft, E(1), 1))).toBe(false);
    expect(sameDraft(draft, setEntryNote(draft, E(1), "x"))).toBe(false);
  });

  it("leaves unavailable entries out of what readers see", () => {
    const draft = sample();
    draft.entries = draft.entries.map((entry) =>
      entry.id === E(1) ? { ...entry, recommendation: null } : entry,
    );
    expect(visibleEntries(draft).map((entry) => entry.id)).not.toContain(E(1));
    expect(toSaveInput(draft, 1).entries).toHaveLength(5);
  });
});

describe("validation", () => {
  const valid = {
    revision: 1,
    title: "Cafés",
    description: null,
    sections: [{ id: S1, title: "Breakfast", description: "" }],
    entries: [{ id: E(1), publicationId: uuid(1), sectionId: S1, note: "" }],
  };

  it("cleans plain text and drops empty values", () => {
    const parsed = saveGuideSchema.parse({
      ...valid,
      title: "  Best\u0007  cafés\n",
      description: "One\r\nTwo ",
      entries: [{ ...valid.entries[0], note: "  \n " }],
    });
    expect(parsed.title).toBe("Best cafés");
    expect(parsed.description).toBe("One\nTwo");
    expect(parsed.entries[0].note).toBeNull();
    expect(parsed.sections[0].description).toBeNull();
  });

  it("limits lengths, counting an emoji once", () => {
    const title = "🍊".repeat(GUIDE_TITLE_MAX);
    expect(saveGuideSchema.safeParse({ ...valid, title }).success).toBe(true);
    expect(saveGuideSchema.safeParse({ ...valid, title: `${title}!` }).success).toBe(false);
    const note = "a".repeat(GUIDE_NOTE_MAX + 1);
    expect(
      saveGuideSchema.safeParse({ ...valid, entries: [{ ...valid.entries[0], note }] }).success,
    ).toBe(false);
  });

  it("needs a title, for the collection and for each section", () => {
    expect(saveGuideSchema.safeParse({ ...valid, title: " \u0001 " }).success).toBe(false);
    const sections = [{ ...valid.sections[0], title: " " }];
    expect(saveGuideSchema.safeParse({ ...valid, sections }).success).toBe(false);
  });

  it("rejects unknown sections, unknown fields and too many entries", () => {
    const stray = [{ ...valid.entries[0], sectionId: S2 }];
    expect(saveGuideSchema.safeParse({ ...valid, entries: stray }).success).toBe(false);
    expect(saveGuideSchema.safeParse({ ...valid, user_id: uuid(1) }).success).toBe(false);
    const many = Array.from({ length: GUIDE_ENTRIES_MAX + 1 }, (_, n) => ({
      ...valid.entries[0],
      id: uuid(1000 + n),
    }));
    expect(saveGuideSchema.safeParse({ ...valid, entries: many }).success).toBe(false);
  });

  it("checks addresses", () => {
    expect(guideSlugSchema.safeParse("best-cafes-1a2b3c4d").success).toBe(true);
    for (const slug of ["", "Best", "a--b", "../etc", "a,b", "-a"]) {
      expect(guideSlugSchema.safeParse(slug).success, slug).toBe(false);
    }
  });
});

const guideRow = {
  id: uuid(1),
  slug: "cafes-1a2b3c4d",
  title: "Cafés",
  description: null,
  published_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-03T10:00:00Z",
  author_username: "ravi",
  author_display_name: "Ravi Rao",
  author_avatar_path: null,
  cover_version: null as string | null,
  cover_width: null,
  cover_height: null,
  cover_media_id: null as string | null,
  entry_count: 2,
  like_count: 3,
  preview_ids: [uuid(11), uuid(12)],
};

describe("mapping rows", () => {
  it("prefers the uploaded cover, then the chosen picture, then the first one", () => {
    const uploaded = toGuideSummary({ ...guideRow, cover_version: "abc", cover_media_id: uuid(9) });
    expect(guideImage(uploaded!)?.src).toBe(`/api/guide-covers/${uuid(1)}?v=abc`);
    const chosen = toGuideSummary({ ...guideRow, cover_media_id: uuid(9) });
    expect(guideImage(chosen!)?.src).toBe(`/api/public-media/${uuid(9)}`);
    const automatic = toGuideSummary(guideRow);
    expect(guideImage(automatic!)?.src).toBe(`/api/public-media/${uuid(11)}`);
    expect(guideImage({ cover: null, previews: [] })).toBeNull();
  });

  it("drops public rows with missing parts", () => {
    expect(
      toGuideSummary({ ...guideRow, author_username: null } as unknown as Parameters<
        typeof toGuideSummary
      >[0]),
    ).toBeNull();
    expect(
      toGuideEntry({ entry_id: E(1), id: null } as unknown as Parameters<typeof toGuideEntry>[0]),
    ).toBeNull();
  });

  it("counts what's unavailable for the owner", () => {
    const own = toOwnGuideSummary({
      ...guideRow,
      kind: "manual",
      visibility: "private",
      created_at: "2026-12-01T10:00:00Z",
      revision: 4,
      cover_publication_id: null,
      total_count: 5,
      own_count: 2,
      undecided_count: 0,
    } as Parameters<typeof toOwnGuideSummary>[0]);
    expect(own).toMatchObject({ visibility: "private", count: 2, unavailable: 3, revision: 4 });
  });

  it("takes anything but public for private", () => {
    const row = { ...guideRow, kind: "manual", visibility: "unheard of" };
    expect(
      toOwnGuideSummary(row as unknown as Parameters<typeof toOwnGuideSummary>[0]).visibility,
    ).toBe("private");
  });

  it("offers private saves only through their published recommendation", () => {
    const item = { id: uuid(60), title: "Quiet spot", type: "place" };
    expect(toGuideSource(item, null)).toMatchObject({ recommendation: null, unpublishedId: null });
    expect(
      toGuideSource({ ...item, publication: { id: uuid(61), status: "unpublished" } }, null),
    ).toMatchObject({ recommendation: null, unpublishedId: uuid(61) });
  });
});

describe("rendering", () => {
  const own = { ...sample(), title: "Mornings in Lisbon" };
  const page = {
    title: own.title,
    description: "<script>alert(1)</script> & slow coffee",
    author: { username: "ravi", displayName: "Ravi Rao", avatarUrl: null },
    publishedAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T12:00:00Z",
    cover: null,
    previews: [],
    sections: own.sections,
    entries: visibleEntries(setEntryNote(own, E(3), "Ask for the <b>window</b> seat")),
  };

  it("lays out sections in order, with both authors credited", () => {
    const html = renderToStaticMarkup(createElement(GuideView, { guide: page }));
    const at = (text: string) => html.indexOf(text);
    expect(at("Café 1")).toBeGreaterThan(at("Mornings in Lisbon"));
    expect(at("Café 1")).toBeLessThan(at("Café 2"));
    expect(at("Café 2")).toBeLessThan(at("Breakfast"));
    expect(at("Breakfast")).toBeLessThan(at("Café 3"));
    expect(at("Café 4")).toBeLessThan(at(">Late<"));
    expect(html).toContain('href="/u/ravi"');
    expect(html).toContain('href="/u/mira"');
    expect(html).toContain(`href="/p/${uuid(3)}"`);
    expect(html).toContain("5 picks");
    expect(html).toContain("Published");
  });

  it("shows text as text", () => {
    const html = renderToStaticMarkup(createElement(GuideView, { guide: page }));
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;b&gt;window&lt;/b&gt;");
  });

  it("has no links in the editor's preview", () => {
    const html = renderToStaticMarkup(createElement(GuideView, { guide: page, linked: false }));
    expect(html).not.toContain("<a ");
  });

  it("says so when nothing is available", () => {
    const html = renderToStaticMarkup(
      createElement(GuideView, { guide: { ...page, sections: [], entries: [] } }),
    );
    expect(html).toContain("nothing to see in this collection yet");
    // Not how much there is that can't be seen.
    expect(html).not.toMatch(/\d+ pick/);
  });

  it("says the same on the card of one", () => {
    const html = renderToStaticMarkup(
      createElement(GuideCard, { guide: toGuideSummary({ ...guideRow, entry_count: 0 })! }),
    );
    expect(html).toContain("Nothing to see yet");
    expect(html).not.toContain("0 pick");
  });

  it("links a card to its page and its author", () => {
    const html = renderToStaticMarkup(
      createElement(GuideCard, { guide: toGuideSummary(guideRow)! }),
    );
    expect(html).toContain('href="/collections/cafes-1a2b3c4d"');
    expect(html).toContain('href="/u/ravi"');
    expect(html).toContain("2 picks");
  });

  it("starts the editor from what's saved", () => {
    const guide = {
      title: own.title,
      description: null,
      sections: own.sections,
      entries: own.entries,
    } as unknown as OwnGuide;
    expect(sameDraft(draftFrom(guide), own)).toBe(true);
  });
});
