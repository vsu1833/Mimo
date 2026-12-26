import { describe, expect, it } from "vitest";
import type { AiNotes } from "@/features/enrichment/notes";
import { ownTextKind } from "@/features/enrichment/own-text";
import type { LibraryItem } from "@/features/library/types";
import { savedFacts, savedHeadline } from "./headline";
import { keptPrivate, madeFrom, notesState, withoutAi } from "./notes-state";

const item = (over: Partial<LibraryItem> = {}): LibraryItem => ({
  id: "1",
  type: "article",
  title: "How bread rises",
  description: null,
  originalUrl: "https://example.com/bread",
  canonicalUrl: "https://example.com/bread",
  source: null,
  thumbnailUrl: null,
  metadata: {},
  notes: null,
  review: null,
  origin: "link",
  favorite: false,
  status: "saved",
  rating: null,
  completedOn: null,
  archivedAt: null,
  deletedAt: null,
  createdAt: "2026-12-14T10:00:00Z",
  updatedAt: "2026-12-14T10:00:00Z",
  files: [],
  enrichment: { status: "ready", error: null },
  lockedFields: [],
  tags: [],
  collections: [],
  ...over,
});

describe("the lines around a title", () => {
  it("say what it is, where it's from, how long it is and who made it", () => {
    const video = item({
      type: "video",
      source: "YouTube",
      metadata: {
        details: { creator: "3Blue1Brown", published: "2017-10-05", duration: "19 min" },
        link: { seconds: 1120 },
      },
    });
    expect(savedHeadline(video)).toEqual({
      label: "Video",
      facts: ["YouTube", "19 min", "by 3Blue1Brown", "Oct 5, 2017"],
    });
    expect(savedHeadline(item({ metadata: { link: { minutes: 23 } } }))).toEqual({
      label: "Article",
      facts: ["example.com", "23 min read"],
    });
  });

  it("don't say anything twice", () => {
    const project = item({
      type: "website",
      title: "expressjs/express",
      source: "GitHub",
      metadata: { link: { author: "expressjs", repository: { language: "JavaScript" } } },
    });
    expect(savedHeadline(project)).toEqual({ label: "Project", facts: ["GitHub"] });
    const image = item({ type: "image", source: "Image", originalUrl: null, canonicalUrl: null });
    expect(savedHeadline(image)).toEqual({ label: "Image", facts: [] });
  });

  it("name the first authors of a paper, and all of them beside it", () => {
    const authors = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Kurt Gödel"];
    const paper = item({
      metadata: { link: { paper: { authors, doi: "10.1000/a<b" } } },
    });
    expect(savedHeadline(paper).facts).toContain("by Ada Lovelace, Alan Turing and 2 others");
    expect(savedFacts(paper)).toEqual([
      { name: "Authors", value: authors.join(", ") },
      { name: "DOI", value: "10.1000/a<b", href: "https://doi.org/10.1000/a%3Cb" },
      { name: "Saved", at: "2026-12-14T10:00:00Z" },
    ]);
  });

  it("only give the day for one's own words", () => {
    expect(savedHeadline(item({ type: "note" }))).toEqual({
      label: "Note",
      facts: [],
      written: "2026-12-14T10:00:00Z",
    });
    expect(savedFacts(item({ type: "note" }))).toEqual([]);
  });

  it("list what's known of a project", () => {
    const project = item({
      type: "website",
      metadata: {
        link: {
          repository: {
            language: "JavaScript",
            license: "MIT",
            homepage: "https://www.expressjs.com/",
            updatedAt: "2026-12-01T00:00:00Z",
            archived: true,
          },
        },
      },
    });
    expect(savedFacts(project).slice(0, 5)).toEqual([
      { name: "Language", value: "JavaScript" },
      { name: "License", value: "MIT" },
      { name: "Website", value: "expressjs.com", href: "https://www.expressjs.com/" },
      { name: "Last updated", value: "Dec 1, 2026" },
      { name: "State", value: "Archived: its makers no longer work on it" },
    ]);
  });
});

describe("where a save is on its way to AI notes", () => {
  const on = { on: true, seesOwn: true };
  const off = { on: false, seesOwn: false };
  const notes = { basis: "article", partial: false } as AiNotes;
  const read = (ai: string) => item({ metadata: { enrichment: { ai } } });

  it("never offers any for someone's own words, or for nothing at all", () => {
    expect(notesState(item({ type: "note" }), null, on)).toBe("none");
    expect(notesState(item({ originalUrl: null, canonicalUrl: null }), null, on)).toBe("none");
  });

  it("says when they aren't turned on, and shows those that were made before", () => {
    expect(notesState(read("not_configured"), null, off)).toBe("off");
    expect(notesState(item(), notes, off)).toBe("made");
    const older = item({ metadata: { insights: { summary: "Short", summary_source: "ai" } } });
    expect(notesState(older, null, off)).toBe("made");
  });

  it("says without a service what that means for this save", () => {
    const upload = (kind: "image" | "document") =>
      item({
        originalUrl: null,
        canonicalUrl: null,
        files: [{ id: "f", kind }] as LibraryItem["files"],
      });
    expect(withoutAi(item(), true)).toMatch(/only shows what the source itself says/);
    expect(withoutAi(upload("document"), false)).toMatch(/If it's a scan, that takes AI/);
    expect(withoutAi(upload("document"), true)).toBe("AI notes aren't turned on here yet.");
    expect(withoutAi(upload("image"), false)).toBe("AI notes aren't turned on here yet.");
  });

  it("offers them for what was read before there was a service", () => {
    expect(notesState(read("not_configured"), null, on)).toBe("possible");
    expect(notesState(item(), null, on)).toBe("possible");
  });

  it("says why there are none", () => {
    expect(notesState(read("site_opted_out"), null, on)).toBe("opted_out");
    expect(notesState(read("too_little"), null, on)).toBe("too_little");
    expect(notesState(read("failed"), null, on)).toBe("failed");
    expect(notesState(read("kept_private"), null, { on: true, seesOwn: false })).toBe(
      "kept_private",
    );
    // A service that keeps nothing has been set up since.
    expect(notesState(read("kept_private"), null, on)).toBe("possible");
    expect(notesState(read("waiting"), null, on)).toBe("waiting");
    expect(notesState(read("waiting"), notes, on)).toBe("made");
    expect(notesState(read("busy"), null, on)).toBe("busy");
  });

  it("says what isn't given to a service that may keep it", () => {
    const files = [{ id: "f", kind: "image" }] as LibraryItem["files"];
    expect(keptPrivate(item({ originalUrl: null, canonicalUrl: null, files }))).toMatch(
      /your own files aren't given to it/,
    );
    expect(keptPrivate(item())).toMatch(/this page isn't given to it/);
  });

  it("says that it's being read, unless there's something to show", () => {
    const enrichment = { status: "processing" as const, error: null };
    expect(notesState(item({ enrichment }), null, on)).toBe("reading");
    expect(notesState(item({ enrichment }), notes, on)).toBe("made");
    // Its page has been read, and only the notes are missing.
    const { metadata } = read("making");
    expect(notesState(item({ enrichment, metadata }), null, on)).toBe("making");
    expect(notesState(item({ enrichment, metadata }), notes, on)).toBe("made");
  });
});

describe("what notes were made from", () => {
  const from = (basis: AiNotes["basis"], partial = false) =>
    madeFrom({ basis, partial } as AiNotes);

  it("is said plainly, above all when it wasn't the thing itself", () => {
    expect(from("article")).toBe(
      "Made by AI from the text of the page. It can get things wrong, and the original is always one click away.",
    );
    expect(from("description")).toContain("not the video itself");
    expect(from("abstract")).toContain("not the whole paper");
    expect(from("document", true)).toContain("only the first part was read");
    expect(from("video", true)).toContain("Only the first part of it was watched");
    expect(madeFrom(null)).toMatch(/^Made by AI\. /);
  });
});

describe("text someone can add themselves", () => {
  it("is what the page doesn't show to everyone", () => {
    expect(ownTextKind("https://www.youtube.com/watch?v=aircAruvnKk", "video")).toBe("transcript");
    expect(ownTextKind("https://www.instagram.com/reel/abc/", "video")).toBe("post");
    expect(ownTextKind("https://vimeo.com/1", "video")).toBe("transcript");
    expect(ownTextKind("https://nytimes.com/2026/x.html", "article")).toBe("article");
    expect(ownTextKind("https://github.com/expressjs/express", "website")).toBe("article");
  });
});
