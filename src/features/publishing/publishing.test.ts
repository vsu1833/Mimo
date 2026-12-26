import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ITEM_TYPES } from "@/features/library/item-types";
import type { LibraryItem } from "@/features/library/types";
import {
  cleanPublicDetails,
  PUBLIC_DETAIL_KEYS,
  recommendationByline,
  recommendationFacts,
  whatTheyDid,
} from "./public-details";
import { publishInputSchema } from "./schema";
import {
  buildPublication,
  choicesToInput,
  communityInput,
  initialChoices,
  previewRecommendation,
  publishSourceFromItem,
  publishSourceFromPublication,
} from "./source";
import type { OwnPublication } from "./types";

const NOTE = "private: spare key under the plant";

function item(overrides: Partial<LibraryItem> = {}): LibraryItem {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    type: "place",
    title: "Café Lumen",
    description: "Small café with a garden.",
    originalUrl: "https://maps.example.com/lumen?utm_source=x",
    canonicalUrl: "https://maps.example.com/lumen",
    source: null,
    thumbnailUrl: null,
    metadata: {
      details: {
        place_category: "Café",
        city: "Lisbon",
        address: "Rua Nova 3",
        latitude: "38.71",
        longitude: "-9.14",
      },
    },
    notes: NOTE,
    review: "Go early.",
    origin: "link",
    favorite: true,
    status: "completed",
    rating: 9,
    completedOn: "2026-12-01",
    archivedAt: null,
    deletedAt: null,
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
    files: [],
    enrichment: { status: "ready", error: null },
    lockedFields: [],
    tags: [{ id: "t1", name: "secret-tag" }],
    collections: [{ id: "c1", name: "secret-collection", visibility: "private" }],
    ...overrides,
  };
}

const author = { username: "alice", displayName: "Alice", avatarUrl: null };

describe("allowed public details", () => {
  it("match the database allow-list for every type", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/20261225000000_publications.sql"),
      "utf8",
    );
    const body = sql.slice(sql.indexOf("select case content_type"), sql.indexOf("else array[]"));
    for (const type of ITEM_TYPES) {
      const match = body.match(new RegExp(`when '${type}' then array\\[([^\\]]*)\\]`));
      const keys = match ? [...match[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]) : [];
      expect(keys, type).toEqual([...PUBLIC_DETAIL_KEYS[type]]);
    }
  });

  it("never include coordinates", () => {
    for (const keys of Object.values(PUBLIC_DETAIL_KEYS)) {
      expect(keys).not.toContain("latitude");
      expect(keys).not.toContain("longitude");
    }
  });

  it("drops unknown keys and empty values, and clips long text", () => {
    const cleaned = cleanPublicDetails("movie", {
      year: "2016",
      director: "  ",
      genre: "x".repeat(900),
      cast: ["Amy Adams", "", 3],
      notes: NOTE,
    });
    expect(Object.keys(cleaned).sort()).toEqual(["cast", "genre", "year"]);
    expect((cleaned.genre as string).length).toBe(500);
    expect(cleaned.cast).toEqual(["Amy Adams"]);
  });

  it("describe the content for cards", () => {
    expect(recommendationByline("movie", { director: "Denis Villeneuve" })).toBe(
      "Directed by Denis Villeneuve",
    );
    expect(recommendationByline("place", { city: "Lisbon", region: "Portugal" })).toBe(
      "Lisbon, Portugal",
    );
    expect(recommendationFacts("game", { year: "2019", platform: "PC" })).toEqual(["2019", "PC"]);
  });

  it("says what its author did with it, and never that they only want to", () => {
    expect(whatTheyDid("movie", "completed")).toBe("watched this");
    expect(whatTheyDid("book", "in_progress")).toBe("is reading this");
    expect(whatTheyDid("game", "dropped")).toBe("stopped playing this");
    expect(whatTheyDid("movie", null)).toBe("shared this");
    expect(whatTheyDid("article", "completed")).toBe("shared this");
  });
});

describe("what a saved item can offer", () => {
  it("leaves out everything private", () => {
    const source = publishSourceFromItem(item());
    const text = JSON.stringify(source);
    expect(text).not.toContain(NOTE);
    expect(text).not.toContain("secret-tag");
    expect(text).not.toContain("2026-12-01");
    expect(text).not.toContain("latitude");
    expect(source.details.map((d) => d.key).sort()).toEqual(["address", "city", "place_category"]);
    expect(source.link).toEqual({
      url: "https://maps.example.com/lumen",
      host: "maps.example.com",
      source: "maps.example.com",
    });
  });

  it("uses the quote text and its attribution for quotes", () => {
    const source = publishSourceFromItem(
      item({
        type: "quote",
        title: "Attention",
        description: "Attention is the rarest form of generosity.",
        originalUrl: null,
        canonicalUrl: null,
        metadata: { attribution: "Simone Weil", source_title: "Letters" },
      }),
    );
    expect(source.description).toBe("Attention is the rarest form of generosity.");
    expect(Object.fromEntries(source.details.map((d) => [d.key, d.value]))).toEqual({
      attribution: "Simone Weil",
      source_title: "Letters",
    });
  });

  it("offers the saved cover only to its owner's preview", () => {
    const source = publishSourceFromItem(
      item({
        files: [
          {
            id: "f1",
            kind: "thumbnail",
            mimeType: "image/webp",
            byteSize: 1000,
            width: 800,
            height: 600,
            fileName: null,
          },
        ],
      }),
    );
    expect(source.itemCover).toEqual({
      src: "/api/library/assets/f1",
      width: 800,
      height: 600,
      credit: null,
    });
  });

  it("offers a poster found by searching together with whose it is", () => {
    const source = publishSourceFromItem(
      item({
        type: "movie",
        thumbnailUrl: "https://upload.example.org/poster.jpg",
        metadata: {
          thumbnail: { credit: "Wikipedia", credit_url: "https://en.wikipedia.org/wiki/Arrival" },
        },
      }),
    );
    expect(source.itemCover?.credit).toEqual({
      text: "Wikipedia",
      url: "https://en.wikipedia.org/wiki/Arrival",
    });
  });

  it("carries the review and how far its owner is, but not that they want to", () => {
    expect(publishSourceFromItem(item())).toMatchObject({
      review: "Go early.",
      rating: 9,
      experience: "completed",
    });
    expect(publishSourceFromItem(item({ status: "saved" })).experience).toBeNull();
    // Articles are read too, but that's between the reader and their list.
    expect(publishSourceFromItem(item({ type: "article" })).experience).toBeNull();
  });
});

describe("building the public snapshot", () => {
  it("takes values from the saved item; the browser only picks keys", () => {
    const source = publishSourceFromItem(item());
    const built = buildPublication(source, {
      title: "Café Lumen",
      caption: "Best garden in town.",
      description: null,
      rating: 10,
      showRating: true,
      showExperience: true,
      includeLink: false,
      details: ["city", "latitude", "notes"],
      cover: "none",
    });
    expect(built.details).toEqual({ city: "Lisbon" });
    expect(built.source_url).toBeNull();
    expect(built.source).toBeNull();
    expect(built.description).toBeNull();
    expect(JSON.stringify(built)).not.toContain(NOTE);
  });

  it("leaves the rating out when its owner keeps it to themselves", () => {
    const source = publishSourceFromItem(item());
    const input = choicesToInput({ ...initialChoices(source, null), showRating: false });
    expect(buildPublication(source, input)).toMatchObject({ rating: null, shows_rating: false });
    // It's still theirs: hiding it isn't taking it away.
    expect(input.rating).toBe(9);
  });

  it("shares the link only when chosen", () => {
    const source = publishSourceFromItem(item());
    const built = buildPublication(source, {
      ...choicesToInput(initialChoices(source, null)),
      includeLink: true,
    });
    expect(built.source_url).toBe("https://maps.example.com/lumen");
    expect(built.source).toBe("maps.example.com");
  });

  it("starts a new recommendation with everything visible in the preview", () => {
    const source = publishSourceFromItem(item());
    const choices = initialChoices(source, null);
    // What they wrote in their library is what they start from: nobody writes it twice.
    expect(choices.caption).toBe("Go early.");
    expect(choices.rating).toBe(9);
    const preview = previewRecommendation(source, choices, author, null);
    expect(preview.details).toEqual({
      place_category: "Café",
      city: "Lisbon",
      address: "Rua Nova 3",
    });
    expect(preview).toMatchObject({ caption: "Go early.", rating: 9, experience: "completed" });
  });

  it("edits start from what is public now", () => {
    const publication: OwnPublication = {
      id: "p1",
      itemId: null,
      type: "place",
      title: "Café Lumen",
      caption: "Go early.",
      description: null,
      rating: null,
      experience: null,
      showsRating: false,
      showsExperience: false,
      sourceUrl: null,
      source: null,
      details: { city: "Lisbon" },
      publishedAt: "2026-12-02T10:00:00Z",
      cover: null,
      status: "published",
      featuredPosition: null,
      createdAt: "2026-12-02T10:00:00Z",
      updatedAt: "2026-12-02T10:00:00Z",
    };
    const fromItem = initialChoices(publishSourceFromItem(item()), publication);
    expect(fromItem.details).toEqual(["city"]);
    expect(fromItem.includeLink).toBe(false);
    expect(fromItem.includeDescription).toBe(false);
    expect(fromItem.cover).toBe("none");
    // The rating is the item's; whether others see it is the post's.
    expect(fromItem).toMatchObject({ rating: 9, showRating: false, showExperience: false });
    // Once the saved item is gone, only what's already public can be kept.
    const orphan = publishSourceFromPublication(publication);
    expect(orphan.details.map((d) => d.key)).toEqual(["city"]);
    expect(orphan.itemCover).toBeNull();
  });
});

describe("sharing a review with one switch", () => {
  const film = item({
    type: "movie",
    title: "Interstellar",
    description: "A team travels through a wormhole.",
    metadata: { details: { year: "2014", director: "Christopher Nolan" } },
  });

  it("shares what's needed to recognise it, the review and the rating", () => {
    expect(communityInput(film)).toMatchObject({
      title: "Interstellar",
      caption: "Go early.",
      rating: 9,
      showRating: true,
      showExperience: true,
      description: "A team travels through a wormhole.",
      details: ["year", "director"],
    });
  });

  it("leaves out words that may be the person's own", () => {
    expect(communityInput({ ...film, lockedFields: ["description"] }).description).toBeNull();
    // How someone describes a place or a dish wasn't written for others.
    expect(communityInput(item()).description).toBeNull();
    expect(communityInput(item({ type: "recipe" })).description).toBeNull();
    expect(communityInput(item({ type: "image" })).description).toBeNull();
    // A quote is nothing without its words.
    expect(communityInput(item({ type: "quote", description: "Attention…" })).description).toBe(
      "Attention…",
    );
  });

  it("doesn't tell where exactly a place is, or how to reach it", () => {
    const details = {
      place_category: "Café",
      address: "Rua Nova 3",
      city: "Lisbon",
      region: "Portugal",
      website: "https://lumen.example.com",
      phone: "+351 21 000 000",
      hours: "8–18",
    };
    expect(communityInput(item({ metadata: { details } })).details).toEqual([
      "place_category",
      "city",
      "region",
    ]);
  });

  it("doesn't hand out a whole recipe, which may be somebody else's", () => {
    const details = {
      servings: "4",
      total_time: "1 hr",
      ingredients: ["2 eggs"],
      instructions: ["Boil."],
    };
    expect(communityInput(item({ type: "recipe", metadata: { details } })).details).toEqual([
      "servings",
      "total_time",
    ]);
  });

  it("never carries notes, tags, collections or dates", () => {
    const text = JSON.stringify(communityInput(item()));
    for (const secret of [NOTE, "secret-tag", "secret-collection", "2026-12-01"]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("publish input", () => {
  const valid = {
    title: "  Café Lumen ",
    caption: "Great\u0000 coffee",
    description: "",
    rating: null,
    showRating: true,
    showExperience: true,
    includeLink: true,
    details: ["city"],
    cover: "item" as const,
  };

  it("trims, strips control characters and empties to null", () => {
    const parsed = publishInputSchema.parse(valid);
    expect(parsed.title).toBe("Café Lumen");
    expect(parsed.caption).toBe("Great coffee");
    expect(parsed.description).toBeNull();
  });

  it("rejects unknown fields such as notes or tags", () => {
    expect(publishInputSchema.safeParse({ ...valid, notes: NOTE }).success).toBe(false);
    expect(publishInputSchema.safeParse({ ...valid, tags: ["x"] }).success).toBe(false);
  });

  it("rejects bad values", () => {
    expect(publishInputSchema.safeParse({ ...valid, title: " " }).success).toBe(false);
    expect(publishInputSchema.safeParse({ ...valid, rating: 10 }).success).toBe(true);
    expect(publishInputSchema.safeParse({ ...valid, rating: 11 }).success).toBe(false);
    expect(publishInputSchema.safeParse({ ...valid, caption: "x".repeat(5001) }).success).toBe(
      false,
    );
    expect(publishInputSchema.safeParse({ ...valid, details: ["Bad Key"] }).success).toBe(false);
    expect(publishInputSchema.safeParse({ ...valid, cover: "path/to/file" }).success).toBe(false);
  });
});
