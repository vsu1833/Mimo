import { describe, expect, it } from "vitest";
import { toLibraryItem } from "@/features/library/types";
import { inBatches } from "@/lib/in-batches";
import { pickInput, sameShown } from "./picks";
import { chooseShownSchema } from "./schema";
import { allButOwn, ownWork, shareEntries, standsFor, startingChoice, toShareThing } from "./share";
import type { ShareThing } from "./types";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const thing = (n: number, change: Partial<ShareThing> = {}): ShareThing => ({
  itemId: uuid(n),
  title: `Thing ${n}`,
  type: "website",
  image: null,
  line: null,
  own: null,
  posted: false,
  shared: false,
  ...change,
});

type ItemRow = Parameters<typeof toLibraryItem>[0];

function item(change: Partial<ItemRow>) {
  return toLibraryItem({
    id: uuid(1),
    user_id: uuid(2),
    type: "website",
    title: "Quiet spot",
    description: null,
    original_url: null,
    canonical_url: null,
    source: null,
    thumbnail_url: null,
    metadata: {},
    notes: "Only for me",
    review: "I love it",
    origin: "link",
    is_favorite: false,
    status: "saved",
    rating: 9,
    completed_on: null,
    archived_at: null,
    deleted_at: null,
    locked_fields: [],
    enrichment_status: "ready",
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...change,
  } as unknown as ItemRow);
}

describe("what's ticked at first", () => {
  const things = [
    thing(1),
    thing(2, { shared: true }),
    thing(3, { own: "note" }),
    thing(4, { own: "note", shared: true }),
    thing(5, { posted: true }),
  ];

  it("is what others see already, and never something private they don't", () => {
    expect(startingChoice({ kind: "manual", things })).toEqual([uuid(2), uuid(4)]);
    // Going public by itself shows nothing private.
    expect(startingChoice({ kind: "manual", things: [thing(1), thing(3)] })).toEqual([]);
  });

  it("starts with what's in Community when a smart collection shows nothing yet", () => {
    const fresh = things.map((entry) => ({ ...entry, shared: false }));
    expect(startingChoice({ kind: "smart", things: fresh })).toEqual([uuid(5)]);
    expect(startingChoice({ kind: "smart", things })).toEqual([uuid(2), uuid(4)]);
  });

  it("is everything but their own writing and files when they choose all", () => {
    expect(allButOwn([thing(1), thing(2, { own: "note" }), thing(3, { own: "file" })])).toEqual([
      uuid(1),
    ]);
  });
});

describe("a thing in the list of what others may see", () => {
  it("says what it is, and nothing private about it", () => {
    const shown = toShareThing(item({ original_url: "https://example.com" }), false);
    expect(shown).toMatchObject({ itemId: uuid(1), title: "Quiet spot", own: null, posted: false });
    expect(JSON.stringify(shown)).not.toContain("Only for me");
    expect(JSON.stringify(shown)).not.toContain("I love it");
  });

  it("is known in public by its post, or by what's in a collection", () => {
    const saved = item({});
    expect(standsFor(saved)).toBeNull();
    expect(standsFor({ ...saved, pickId: uuid(8) })).toBe(uuid(8));
    const post = { id: uuid(9), status: "published", showsRating: true, showsExperience: true };
    expect(standsFor({ ...saved, pickId: null, publication: post } as typeof saved)).toBe(uuid(9));
  });
});

describe("the entries of the page", () => {
  const entry = (n: number, publication: number | null, change = {}) => ({
    id: uuid(n),
    publicationId: publication === null ? null : uuid(publication),
    sectionId: null as string | null,
    note: null as string | null,
    ...change,
  });
  let made = 0;
  const newId = () => uuid(500 + (made += 1));

  it("keep their place, section and note, and new ones follow", () => {
    const current = [
      entry(10, 100, { sectionId: uuid(70), note: "Start here" }),
      entry(11, 101),
      entry(12, 102),
    ];
    const next = shareEntries(current, [uuid(100), uuid(102), uuid(103)], [], newId);
    expect(next).toEqual([
      { id: uuid(10), publicationId: uuid(100), sectionId: uuid(70), note: "Start here" },
      { id: uuid(12), publicationId: uuid(102), sectionId: null, note: null },
      { id: uuid(501), publicationId: uuid(103), sectionId: null, note: null },
    ]);
  });

  it("puts what's new where it stands in the collection's own order", () => {
    const current = [entry(10, 100), entry(11, 102), entry(12, 104, { sectionId: uuid(70) })];
    const next = shareEntries(
      current,
      [uuid(99), uuid(100), uuid(101), uuid(102), uuid(103), uuid(104)],
      [],
      newId,
    );
    expect(next.map((row) => row.publicationId)).toEqual(
      // What follows in a section doesn't pull anything into it.
      [99, 100, 101, 102, 104, 103].map(uuid),
    );
    expect(next.at(-1)?.sectionId).toBeNull();
  });

  it("stay when they're kept by hand, even if what they were about is gone", () => {
    const current = [entry(10, null, { note: "It was lovely" }), entry(11, 101)];
    expect(shareEntries(current, [], [uuid(10)], newId).map(({ id }) => id)).toEqual([uuid(10)]);
  });

  it("never hold the same thing twice", () => {
    const next = shareEntries([entry(10, 100)], [uuid(100), uuid(104), uuid(104)], [], newId);
    expect(next.map((row) => row.publicationId)).toEqual([uuid(100), uuid(104)]);
  });
});

describe("what others see of a thing in a collection", () => {
  it("is never what its owner thinks of it", () => {
    const shown = pickInput(item({ type: "movie", original_url: "https://example.com/film" }));
    expect(shown).toMatchObject({ caption: null, rating: null, title: "Quiet spot" });
    expect(JSON.stringify(shown)).not.toContain("I love it");
    expect(JSON.stringify(shown)).not.toContain("Only for me");
  });

  it("is what a page says about itself, but nothing that was typed in", () => {
    const words = "Fast, unopinionated, minimalist web framework for node.";
    const found = { original_url: "https://example.com", description: words };
    expect(pickInput(item(found)).description).toBe(words);
    expect(pickInput(item({ ...found, locked_fields: ["description"] })).description).toBeNull();
    expect(pickInput(item({ ...found, enrichment_status: "failed" })).description).toBeNull();
    expect(pickInput(item({ ...found, origin: "file" })).description).toBeNull();
    // A place somebody added may be described in their own words.
    expect(
      pickInput(item({ type: "place", origin: "library", description: words })).description,
    ).toBeNull();
    const long = pickInput(item({ ...found, description: "word ".repeat(200) })).description!;
    expect(long.length).toBeLessThanOrEqual(301);
    expect(long.endsWith("word…")).toBe(true);
  });

  it("is the whole text of a note, which is why that's never ticked beforehand", () => {
    const note = item({ type: "note", description: "Buy oat milk", origin: "written" });
    expect(ownWork(note)).toBe("note");
    expect(pickInput(note).description).toBe("Buy oat milk");
  });

  it("tells found things from own ones", () => {
    expect(ownWork(item({ original_url: "https://example.com" }))).toBeNull();
    expect(ownWork(item({ type: "movie", origin: "library" }))).toBeNull();
  });

  it("is only written again when something about it changed", () => {
    const now = {
      type: "movie" as const,
      title: "Heat",
      description: null,
      source_url: null,
      source: null,
      details: { year: "1995", genre: ["Crime", "Drama"] },
    };
    // The database gives details back in an order of its own.
    expect(sameShown({ ...now, details: { genre: ["Crime", "Drama"], year: "1995" } }, now)).toBe(
      true,
    );
    expect(sameShown({ ...now, title: "Heat (1995)" }, now)).toBe(false);
    expect(sameShown({ ...now, details: null }, now)).toBe(false);
  });
});

describe("what the window may send", () => {
  const input = { collectionId: uuid(1), revision: 3, itemIds: [uuid(2)], entryIds: [] };

  it("is any choice, also none", () => {
    expect(chooseShownSchema.safeParse(input).success).toBe(true);
    expect(chooseShownSchema.safeParse({ ...input, itemIds: [] }).success).toBe(true);
    // Nothing else can be changed along the way.
    expect(chooseShownSchema.safeParse({ ...input, title: "New" }).success).toBe(false);
    expect(chooseShownSchema.safeParse({ ...input, revision: null }).success).toBe(false);
  });

  it("holds no more than others can be shown", () => {
    const itemIds = Array.from({ length: 200 }, (_, n) => uuid(n + 1));
    expect(chooseShownSchema.safeParse({ ...input, itemIds }).success).toBe(true);
    const over = chooseShownSchema.safeParse({ ...input, itemIds, entryIds: [uuid(999)] });
    expect(over.error?.issues[0]?.message).toContain("up to 200");
  });
});

describe("lists in parts", () => {
  it("leaves nothing out", () => {
    expect(inBatches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(inBatches([])).toEqual([]);
  });
});
