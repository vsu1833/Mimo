import { describe, expect, it } from "vitest";
import { itemHost, itemSourceLabel, thumbnailSize, titleRepeatsText, toLibraryItem } from "./types";

const row = {
  id: "00000000-0000-4000-8000-000000000001",
  type: "article",
  title: "How to bake bread",
  description: "A guide",
  original_url: "https://www.example.com/bread?ref=1",
  canonical_url: null,
  source: null,
  thumbnail_url: null,
  metadata: { thumbnail: { width: 800, height: 600 } },
  notes: "for me",
  review: "worth it",
  origin: "link",
  is_favorite: true,
  rating: null,
  completed_on: null,
  status: "in_progress",
  archived_at: null,
  deleted_at: null,
  created_at: "2026-12-19T10:00:00Z",
  updated_at: "2026-12-19T10:00:00Z",
  enrichment_status: "ready",
  enrichment_error: null,
  locked_fields: [] as string[],
};

describe("toLibraryItem", () => {
  it("maps database columns to the UI model", () => {
    const item = toLibraryItem(row);
    expect(item).toMatchObject({
      type: "article",
      originalUrl: "https://www.example.com/bread?ref=1",
      favorite: true,
      status: "in_progress",
      createdAt: "2026-12-19T10:00:00Z",
    });
    expect(Object.keys(item)).not.toContain("user_id");
    // Two different texts: one is never for anyone else, the other can be shared.
    expect(item).toMatchObject({ notes: "for me", review: "worth it", origin: "link" });
  });

  it("falls back safely on unexpected values", () => {
    const item = toLibraryItem({ ...row, type: "unknown", status: "weird", metadata: [1, 2] });
    expect(item.type).toBe("website");
    expect(item.status).toBe("saved");
    expect(item.metadata).toEqual({});
  });
});

describe("item helpers", () => {
  const item = toLibraryItem(row);

  it("derives host, source label and thumbnail size", () => {
    expect(itemHost(item)).toBe("example.com");
    expect(itemSourceLabel(item)).toBe("example.com");
    expect(thumbnailSize(item)).toEqual({ width: 800, height: 600 });
    expect(thumbnailSize({ ...item, metadata: { thumbnail: { width: "800" } } })).toBeNull();
  });

  it("labels notes and quotes", () => {
    expect(itemSourceLabel({ ...item, type: "note" })).toBe("Personal note");
    expect(itemSourceLabel({ ...item, type: "quote", metadata: { attribution: "Rumi" } })).toBe(
      "Rumi",
    );
  });

  it("notices when a title just repeats the start of the text", () => {
    expect(titleRepeatsText({ ...item, title: "Buy", description: "Buy milk" })).toBe(true);
    expect(titleRepeatsText({ ...item, title: "Shopping", description: "Buy milk" })).toBe(false);
  });
});
