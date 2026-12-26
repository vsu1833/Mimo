import type { PublicRecommendation } from "@/features/publishing/types";
import type { SaveGuideInput } from "./schema";
import type { GuideEntry, GuideSection, OwnGuide, OwnGuideEntry } from "./types";

/**
 * The editor's working copy of a guide, and the operations on it. All pure:
 * each returns a new draft (or the same one when nothing changes).
 *
 * `entries` is one flat list; an entry's place among others with the same
 * section is its order there.
 */
export interface GuideDraft {
  title: string;
  description: string;
  sections: GuideSection[];
  entries: OwnGuideEntry[];
}

export function draftFrom(
  guide: Pick<OwnGuide, "title" | "description" | "sections" | "entries">,
): GuideDraft {
  return {
    title: guide.title,
    description: guide.description ?? "",
    sections: guide.sections,
    entries: guide.entries,
  };
}

export interface GuideGroup<Entry> {
  /** Null for the entries outside any section, which come first. */
  section: GuideSection | null;
  entries: Entry[];
}

/** Entries grouped in reading order: unsectioned first, then each section. */
export function groupEntries<Entry extends { sectionId: string | null }>(
  sections: GuideSection[],
  entries: Entry[],
): GuideGroup<Entry>[] {
  const known = new Set(sections.map((section) => section.id));
  return [
    {
      section: null,
      entries: entries.filter((entry) => !entry.sectionId || !known.has(entry.sectionId)),
    },
    ...sections.map((section) => ({
      section,
      entries: entries.filter((entry) => entry.sectionId === section.id),
    })),
  ];
}

function swap<T>(list: T[], a: number, b: number) {
  const next = [...list];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

export function hasRecommendation(draft: GuideDraft, publicationId: string) {
  return draft.entries.some((entry) => entry.publicationId === publicationId);
}

/** Adds a published recommendation at the end of a section (once per guide). */
export function addEntry(
  draft: GuideDraft,
  recommendation: PublicRecommendation,
  id: string,
  sectionId: string | null = null,
): GuideDraft {
  if (hasRecommendation(draft, recommendation.id)) return draft;
  return {
    ...draft,
    entries: [
      ...draft.entries,
      {
        id,
        sectionId,
        note: null,
        publicationId: recommendation.id,
        recommendation,
        ownTitle: null,
      },
    ],
  };
}

/**
 * Puts another recommendation in an entry's place, keeping its position and
 * note. It's a new entry: the old recommendation's link is gone for good.
 */
export function replaceEntry(
  draft: GuideDraft,
  replacedId: string,
  recommendation: PublicRecommendation,
  id: string,
): GuideDraft {
  if (hasRecommendation(draft, recommendation.id)) return draft;
  return {
    ...draft,
    entries: draft.entries.map((entry) =>
      entry.id === replacedId
        ? { ...entry, id, publicationId: recommendation.id, recommendation, ownTitle: null }
        : entry,
    ),
  };
}

export function removeEntry(draft: GuideDraft, id: string): GuideDraft {
  return { ...draft, entries: draft.entries.filter((entry) => entry.id !== id) };
}

export function setEntryNote(draft: GuideDraft, id: string, note: string): GuideDraft {
  return {
    ...draft,
    entries: draft.entries.map((entry) => (entry.id === id ? { ...entry, note } : entry)),
  };
}

/** Moves an entry one place up or down within its section. */
export function moveEntry(draft: GuideDraft, id: string, delta: -1 | 1): GuideDraft {
  const index = draft.entries.findIndex((entry) => entry.id === id);
  if (index < 0) return draft;
  const { sectionId } = draft.entries[index];
  for (let i = index + delta; i >= 0 && i < draft.entries.length; i += delta) {
    if (draft.entries[i].sectionId === sectionId) {
      return { ...draft, entries: swap(draft.entries, index, i) };
    }
  }
  return draft;
}

/** Puts an entry at the end of another section (or outside them all). */
export function moveEntryToSection(
  draft: GuideDraft,
  id: string,
  sectionId: string | null,
): GuideDraft {
  const entry = draft.entries.find((candidate) => candidate.id === id);
  if (!entry || entry.sectionId === sectionId) return draft;
  return {
    ...draft,
    entries: [...draft.entries.filter((e) => e.id !== id), { ...entry, sectionId }],
  };
}

export function addSection(draft: GuideDraft, id: string): GuideDraft {
  return { ...draft, sections: [...draft.sections, { id, title: "", description: null }] };
}

export function updateSection(
  draft: GuideDraft,
  id: string,
  change: Partial<Omit<GuideSection, "id">>,
): GuideDraft {
  return {
    ...draft,
    sections: draft.sections.map((s) => (s.id === id ? { ...s, ...change } : s)),
  };
}

/** Removes a section; its recommendations stay, outside any section. */
export function removeSection(draft: GuideDraft, id: string): GuideDraft {
  return {
    ...draft,
    sections: draft.sections.filter((section) => section.id !== id),
    entries: draft.entries.map((e) => (e.sectionId === id ? { ...e, sectionId: null } : e)),
  };
}

export function moveSection(draft: GuideDraft, id: string, delta: -1 | 1): GuideDraft {
  const index = draft.sections.findIndex((section) => section.id === id);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= draft.sections.length) return draft;
  return { ...draft, sections: swap(draft.sections, index, target) };
}

/** What's sent when saving: entries in reading order, without their content. */
export function toSaveInput(draft: GuideDraft, revision: number): SaveGuideInput {
  return {
    revision,
    title: draft.title,
    description: draft.description,
    sections: draft.sections.map(({ id, title, description }) => ({ id, title, description })),
    entries: groupEntries(draft.sections, draft.entries).flatMap((group) =>
      group.entries.map((entry) => ({
        id: entry.id,
        publicationId: entry.publicationId,
        sectionId: group.section?.id ?? null,
        note: entry.note,
      })),
    ),
  };
}

/** Whether two drafts would save the same thing. */
export function sameDraft(a: GuideDraft, b: GuideDraft) {
  return JSON.stringify(toSaveInput(a, 0)) === JSON.stringify(toSaveInput(b, 0));
}

/** The draft as visitors would see it: unavailable entries are left out. */
export function visibleEntries(draft: GuideDraft): GuideEntry[] {
  return draft.entries.flatMap((entry) =>
    entry.recommendation
      ? [
          {
            id: entry.id,
            sectionId: entry.sectionId,
            note: entry.note?.trim() || null,
            recommendation: entry.recommendation,
          },
        ]
      : [],
  );
}
