import { describe, expect, it } from "vitest";
import { mergeResults, type ItemContent } from "./merge";

const started: ItemContent = {
  type: "website",
  title: "example.com",
  description: null,
  original_url: null,
  metadata: {},
  locked_fields: [],
};
const metadataOf = (update: { metadata?: unknown }) =>
  update.metadata as Record<string, Record<string, unknown>>;

describe("mergeResults", () => {
  it("fills in an item nobody touched", () => {
    const update = mergeResults(started, started, {
      type: "recipe",
      title: "Lemon pasta",
      description: "Bright and quick.",
      details: { values: { servings: "4" }, partial: false },
      link: { site_name: "Example" },
    });
    expect(update).toMatchObject({
      type: "recipe",
      title: "Lemon pasta",
      description: "Bright and quick.",
      metadata: { details: { servings: "4" }, link: { site_name: "Example" } },
    });
  });

  it("gives something found by its name a page of its own, unless it has one", () => {
    const page = { url: "https://en.wikipedia.org/wiki/Past_Lives_(film)", source: "Wikipedia" };
    expect(mergeResults(started, started, { page })).toMatchObject({
      original_url: page.url,
      canonical_url: page.url,
      source: "Wikipedia",
    });
    const linked = { ...started, original_url: "https://example.com/film" };
    expect(mergeResults(linked, started, { page })).not.toHaveProperty("original_url");
  });

  it("keeps what changed while the page was being read", () => {
    const current: ItemContent = {
      ...started,
      type: "tv_show",
      title: "My title",
      description: "My words",
      metadata: { progress: { season: 2 }, details: { seasons: "3" }, thumbnail: { width: 9 } },
      locked_fields: ["details", "cover"],
    };
    const update = mergeResults(current, started, {
      type: "article",
      title: "Page title",
      description: "Page words",
      details: { values: { author: "Someone" }, partial: false },
      thumbnail: { width: 100 },
    });
    expect(update.type).toBeUndefined();
    expect(update.title).toBeUndefined();
    expect(update.description).toBeUndefined();
    expect(update.metadata).toEqual({
      progress: { season: 2 },
      details: { seasons: "3" },
      thumbnail: { width: 9 },
    });
  });

  it("keeps a locked title even if it's the same as before", () => {
    const current = { ...started, locked_fields: ["title"] };
    expect(mergeResults(current, started, { title: "Page title" }).title).toBeUndefined();
  });

  it("keeps the person's summary and their answer about tags", () => {
    const current: ItemContent = {
      ...started,
      metadata: {
        insights: { summary: "Mine", summary_source: "user", suggested_tags_dismissed: true },
      },
    };
    const update = mergeResults(current, started, {
      insights: {
        values: { summary: "AI", summary_source: "ai", keywords: ["a"] },
        analyzed: true,
      },
    });
    expect(metadataOf(update).insights).toEqual({
      summary: "Mine",
      summary_source: "user",
      suggested_tags_dismissed: true,
      keywords: ["a"],
    });
  });

  it("doesn't erase an earlier analysis when trying again fails", () => {
    const insights = { summary: "Good", summary_source: "ai", generated_at: "2026-01-01" };
    const before: ItemContent = {
      ...started,
      metadata: { insights, details: { servings: "4", cuisine: "Thai" } },
    };
    const update = mergeResults(before, before, {
      insights: { values: { page_summary: "Meh" }, analyzed: false },
      details: { values: { servings: "6" }, partial: true },
    });
    expect(metadataOf(update).insights).toEqual(insights);
    expect(metadataOf(update).details).toEqual({ servings: "6", cuisine: "Thai" });
  });
});
