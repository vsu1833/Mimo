import { describe, expect, it, vi } from "vitest";
import type { LibraryItem } from "@/features/library/types";

vi.mock("@/features/profile/data", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { searchArgs } = await import("@/features/library/data");
const { normalizeDetails } = await import("@/features/library/details");
const { statusLabel, statusesFor } = await import("@/features/library/item-types");
const { describeRules, smartRulesSchema } = await import("@/features/library/organize");
const { compareItems, defaultListParams, listHref, matchesList, parseListParams, releaseYear } =
  await import("@/features/library/query");
const { getLibrarySection } = await import("@/features/library/sections");
const {
  bookEditSchema,
  gameEditSchema,
  mediaProgressSchema,
  movieEditSchema,
  progressSchema,
  tvShowEditSchema,
} = await import("@/features/library/tracker-schema");
const { bookPercent, itemProgress, primaryPlatform, progressKey, progressLabel } =
  await import("./progress");
const { mediaHintFromOgType, mediaHintFromTitle } =
  await import("@/features/enrichment/media-hint");
const { structuredFromJsonLd } = await import("@/features/enrichment/structured");

function item(overrides: Partial<LibraryItem> = {}): LibraryItem {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    type: "movie",
    title: "Arrival",
    description: null,
    originalUrl: null,
    canonicalUrl: null,
    source: null,
    thumbnailUrl: null,
    metadata: {},
    notes: null,
    review: null,
    origin: "library",
    favorite: false,
    rating: null,
    completedOn: null,
    status: "saved",
    archivedAt: null,
    deletedAt: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    files: [],
    enrichment: { status: "ready", error: null },
    lockedFields: [],
    tags: [],
    collections: [],
    ...overrides,
  };
}

const base = { title: "Arrival", description: "", notes: "" };
// Complete forms, as the editor sends them.
const movie = { ...base, year: "", genre: "", director: "", cast: "", runtime: "" };
const show = { ...base, year: "", genre: "", creator: "", cast: "", seasons: "" };
const book = { ...base, author: "", genre: "", publisher: "", year: "", pages: "", isbn: "" };
const game = { ...base, platforms: [] as string[], genre: "", developer: "", year: "" };

describe("statuses", () => {
  it("words each kind's statuses and offers Dropped only where it fits", () => {
    expect(statusLabel("movie", "saved")).toBe("Want to watch");
    expect(statusLabel("movie", "completed")).toBe("Watched");
    expect(statusLabel("tv_show", "dropped")).toBe("Dropped");
    expect(statusLabel("book", "in_progress")).toBe("Reading");
    expect(statusLabel("game", "in_progress")).toBe("Playing");
    expect(statusesFor("movie")).toEqual(["saved", "completed"]);
    expect(statusesFor("game")).toEqual(["saved", "in_progress", "completed", "dropped"]);
    expect(statusesFor("note")).toEqual([]);
  });

  it("accepts dropped as a status", () => {
    expect(progressSchema.safeParse({ status: "dropped" }).success).toBe(true);
    expect(progressSchema.safeParse({ status: "abandoned" }).success).toBe(false);
  });
});

describe("media details", () => {
  it("keeps only real years, page counts, seasons and ISBNs", () => {
    expect(normalizeDetails("book", { year: "First published 1603", pages: "352 pages" })).toEqual({
      year: "1603",
      pages: "352",
    });
    expect(normalizeDetails("book", { year: "soon", pages: "lots", isbn: "12345" })).toEqual({});
    expect(normalizeDetails("book", { isbn: "ISBN 978-0-14-118776-1" }).isbn).toBe("9780141187761");
    expect(normalizeDetails("book", { isbn: "0-306-40615-x" }).isbn).toBe("030640615X");
    expect(normalizeDetails("tv_show", { seasons: "4 seasons", year: "2019–2023" })).toEqual({
      seasons: "4",
      year: "2019",
    });
    expect(normalizeDetails("tv_show", { seasons: "0" }).seasons).toBeUndefined();
    expect(normalizeDetails("game", { platform: "PC, PS5", developer: "FromSoftware" })).toEqual({
      platform: "PC, PS5",
      developer: "FromSoftware",
    });
  });
});

describe("edit validation", () => {
  it("validates release years", () => {
    expect(movieEditSchema.safeParse({ ...movie, year: "2016" }).success).toBe(true);
    expect(movieEditSchema.safeParse({ ...movie, year: "16" }).success).toBe(false);
    expect(movieEditSchema.safeParse({ ...movie, year: "3020" }).success).toBe(false);
    expect(movieEditSchema.safeParse({ ...movie, year: "" }).data?.year).toBeNull();
    expect(movieEditSchema.safeParse({ ...movie, title: "  " }).success).toBe(false);
  });

  it("validates seasons, pages and ISBNs", () => {
    expect(tvShowEditSchema.safeParse({ ...show, seasons: "3" }).data?.seasons).toBe("3");
    expect(tvShowEditSchema.safeParse({ ...show, seasons: "0" }).success).toBe(false);
    expect(tvShowEditSchema.safeParse({ ...show, seasons: "2.5" }).success).toBe(false);
    expect(bookEditSchema.safeParse({ ...book, pages: "1,024" }).data?.pages).toBe("1024");
    expect(bookEditSchema.safeParse({ ...book, pages: "-3" }).success).toBe(false);
    expect(bookEditSchema.safeParse({ ...book, isbn: "978-0-14-118776-1" }).data?.isbn).toBe(
      "9780141187761",
    );
    expect(bookEditSchema.safeParse({ ...book, isbn: "12-34" }).success).toBe(false);
  });

  it("cleans and limits platforms", () => {
    const parsed = gameEditSchema.safeParse({ ...game, platforms: [" PC ", "PC", "Switch", ""] });
    expect(parsed.data?.platforms).toEqual(["PC", "Switch"]);
    expect(gameEditSchema.safeParse({ ...game, platforms: ["PC, Mac"] }).success).toBe(false);
    expect(
      gameEditSchema.safeParse({
        ...game,
        platforms: Array.from({ length: 13 }, (_, i) => `P${i}`),
      }).success,
    ).toBe(false);
    expect(gameEditSchema.safeParse({ ...game, platforms: ["x".repeat(41)] }).success).toBe(false);
  });

  it("validates progress ranges", () => {
    expect(mediaProgressSchema.safeParse({ season: 2, episode: 5 }).success).toBe(true);
    expect(mediaProgressSchema.safeParse({ season: 0 }).success).toBe(false);
    expect(mediaProgressSchema.safeParse({ episode: 1.5 }).success).toBe(false);
    expect(mediaProgressSchema.safeParse({ percent: 101 }).success).toBe(false);
    expect(mediaProgressSchema.safeParse({ page: 10, percent: 10 }).success).toBe(false);
    expect(mediaProgressSchema.safeParse({ page: 10, extra: 1 }).success).toBe(false);
    expect(mediaProgressSchema.safeParse({ season: null, episode: null }).success).toBe(true);
  });
});

describe("progress", () => {
  it("reads progress defensively and labels it", () => {
    const show = item({ type: "tv_show", metadata: { progress: { season: 2, episode: 5 } } });
    expect(progressLabel(show)).toBe("S2 · E5");
    expect(progressLabel(show, true)).toBe("Season 2, episode 5");
    expect(itemProgress(item({ metadata: { progress: { season: "2" } } })).season).toBeNull();
    expect(itemProgress(item({ metadata: { progress: [1] } })).season).toBeNull();
  });

  it("keeps the progress form while anything but the progress changes", () => {
    const before = item({ type: "book", metadata: { progress: { page: 10 } } });
    const edited: LibraryItem = {
      ...before,
      status: "in_progress",
      updatedAt: "2030-01-01T00:00:00.000Z",
      metadata: { ...before.metadata, rating: 4 },
    };
    expect(progressKey(edited)).toBe(progressKey(before));
    const read = item({ type: "book", metadata: { progress: { page: 11 } } });
    expect(progressKey(read)).not.toBe(progressKey(before));
    const percent = item({ type: "book", metadata: { progress: { percent: 10 } } });
    expect(progressKey(percent)).not.toBe(progressKey(before));
  });

  it("works out reading progress", () => {
    const book = (
      progress: object,
      pages?: string,
      status: LibraryItem["status"] = "in_progress",
    ) =>
      item({
        type: "book",
        status,
        metadata: { progress, details: pages ? { pages } : {} },
      });
    expect(progressLabel(book({ page: 120 }, "352"))).toBe("p. 120 of 352");
    expect(bookPercent(book({ page: 176 }, "352"))).toBe(50);
    expect(bookPercent(book({ percent: 40 }))).toBe(40);
    expect(bookPercent(book({ page: 10 }))).toBeNull();
    expect(bookPercent(book({}, undefined, "completed"))).toBe(100);
  });

  it("shows a game's first platform", () => {
    expect(primaryPlatform(item({ type: "game", metadata: { details: { platform: "PC" } } }))).toBe(
      "PC",
    );
    expect(
      primaryPlatform(
        item({ type: "game", metadata: { details: { platform: "PC, PS5, Switch" } } }),
      ),
    ).toBe("PC +2");
  });
});

describe("filters, sorts and search", () => {
  it("reads and writes status, detail and rating filters", () => {
    const params = parseListParams({
      progress: "dropped",
      genre: "  Science   fiction ",
      author: "Le Guin",
      device: "PC",
      rated: "8",
      sort: "year",
    });
    expect(params).toMatchObject({
      progress: "dropped",
      genre: "Science fiction",
      author: "Le Guin",
      device: "PC",
      rated: 8,
      sort: "year",
    });
    expect(parseListParams({ rated: "11", progress: "x" })).toMatchObject({
      rated: null,
      progress: null,
    });
    expect(listHref("/library/books", { ...defaultListParams, author: "Le Guin", rated: 3 })).toBe(
      "/library/books?author=Le+Guin&rated=3",
    );
  });

  it("passes detail filters and smart-collection genre to the database search", () => {
    const books = getLibrarySection("books").scope!;
    const { args } = searchArgs(
      books,
      { ...defaultListParams, author: "le guin", progress: "active", rated: 4, sort: "year" },
      { rules: { genre: "fantasy" } },
    );
    expect(args).toMatchObject({
      p_types: ["book"],
      p_statuses: ["in_progress"],
      p_min_rating: 4,
      p_sort: "year",
      p_facets: [
        { key: "author", value: "le guin" },
        { key: "genre", value: "fantasy" },
      ],
    });
    const games = getLibrarySection("games").scope!;
    expect(searchArgs(games, { ...defaultListParams, device: "PC" }).args.p_facets).toEqual([
      { key: "platform", value: "PC" },
    ]);
    expect(searchArgs(games, defaultListParams).args.p_facets).toBeUndefined();
  });

  it("matches and orders items on the client like the database", () => {
    const scope = getLibrarySection("movies").scope!;
    const drama = item({
      metadata: { details: { genre: "Drama, Sci-Fi", year: "2016" } },
      rating: 5,
    });
    const comedy = item({
      id: "00000000-0000-4000-8000-000000000002",
      metadata: { details: { genre: "Comedy", year: "1999" } },
      rating: 3,
    });
    const params = { ...defaultListParams, genre: "sci-fi" };
    expect(matchesList(drama, scope, params)).toBe(true);
    expect(matchesList(comedy, scope, params)).toBe(false);
    expect(matchesList(comedy, scope, { ...defaultListParams, rated: 4 })).toBe(false);
    expect([comedy, drama].sort(compareItems("year")).map((i) => i.id)).toEqual([
      drama.id,
      comedy.id,
    ]);
    expect(releaseYear(item({ metadata: { details: { year: "c. 1999" } } }))).toBe(1999);
  });

  it("gives each media section its own status chips and filters", () => {
    expect(getLibrarySection("movies").tracker?.statuses.map((s) => s.label)).toEqual([
      "Want to watch",
      "Watched",
    ]);
    expect(getLibrarySection("tv-shows").tracker?.statuses.at(-1)?.label).toBe("Dropped");
    expect(getLibrarySection("books").tracker?.facets).toEqual(["author", "genre"]);
    expect(getLibrarySection("games").tracker?.facets).toEqual(["device", "genre"]);
    expect(getLibrarySection("movies").tracker?.sorts).toContain("rating");
  });

  it("accepts a genre rule in smart collections", () => {
    const parsed = smartRulesSchema.safeParse({ types: ["book"], genre: "  Fantasy " });
    expect(parsed.data).toEqual({ types: ["book"], genre: "Fantasy" });
    expect(smartRulesSchema.safeParse({ genre: "" }).success).toBe(false);
    expect(smartRulesSchema.safeParse({ statuses: ["dropped"] }).success).toBe(true);
    expect(describeRules({ types: ["book"], genre: "Fantasy" }, new Map())).toContain(
      "genre “Fantasy”",
    );
  });
});

describe("classification", () => {
  it("guesses films, shows and games from trailer titles only", () => {
    expect(mediaHintFromTitle("DUNE: PART TWO | Official Trailer 3")).toBe("movie");
    expect(mediaHintFromTitle("Severance — Season 2 Official Trailer | Apple TV+")).toBe("tv_show");
    expect(mediaHintFromTitle("Hollow Knight: Silksong - Gameplay Trailer")).toBe("game");
    expect(mediaHintFromTitle("How I make sourdough")).toBeNull();
    expect(mediaHintFromOgType("video.movie")).toBe("movie");
    expect(mediaHintFromOgType("video.episode")).toBe("tv_show");
    expect(mediaHintFromOgType("article")).toBeNull();
  });

  it("reads video games and extra book and series details from structured data", () => {
    const game = structuredFromJsonLd([
      {
        "@type": "VideoGame",
        name: "Outer Wilds",
        gamePlatform: ["PC", "PlayStation 4"],
        genre: "Adventure",
        author: { "@type": "Organization", name: "Mobius Digital" },
        datePublished: "2019-05-28",
      },
    ])!;
    expect(game.type).toBe("game");
    expect(game.details).toMatchObject({
      platform: "PC, PlayStation 4",
      genre: "Adventure",
      developer: "Mobius Digital",
      year: "2019",
    });
    const book = structuredFromJsonLd([
      {
        "@type": "Book",
        name: "The Dispossessed",
        author: { "@type": "Person", name: "Ursula K. Le Guin" },
        numberOfPages: 387,
        publisher: { "@type": "Organization", name: "Harper & Row" },
      },
    ])!;
    expect(book.details).toMatchObject({ pages: "387", publisher: "Harper & Row" });
    const show = structuredFromJsonLd([{ "@type": "TVSeries", name: "Dark", numberOfSeasons: 3 }])!;
    expect(show.details).toMatchObject({ seasons: "3" });
  });
});
