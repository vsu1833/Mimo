import { describe, expect, it, vi } from "vitest";
import type { AnalysisInput } from "./provider";
import { analysisSchema, finalizeAnalysis, readAnswer, type RawAnalysis } from "./schema";

const given = (input: Partial<AnalysisInput> = {}): AnalysisInput => ({
  currentType: "website",
  basis: "article",
  url: null,
  source: null,
  title: null,
  author: null,
  description: null,
  text: null,
  parts: [],
  topics: [],
  knownDetails: null,
  image: null,
  pdf: null,
  video: null,
  ...input,
});

const raw = (found: Partial<RawAnalysis> = {}): RawAnalysis => ({
  type: "recipe",
  confidence: 0.9,
  title: "Lemon tart",
  overview: "A bright tart.",
  takeaways: [],
  sections: [],
  concepts: [],
  remember: [],
  offers: [],
  built_with: [],
  topics: [],
  tags: [],
  visible_text: null,
  facts: [],
  ingredients: [],
  instructions: [],
  exercises: [],
  steps: [],
  ...found,
});

describe("a model's answer", () => {
  it("counts only if it's in the agreed form", () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    expect(readAnswer(JSON.stringify(raw()))).toEqual(raw());
    expect(log).not.toHaveBeenCalled();
    expect(readAnswer(JSON.stringify({ ...raw(), type: "spaceship" }))).toBeNull();
    // What was wrong is noted, not what it said.
    expect(JSON.stringify(log.mock.calls)).toContain("type: invalid_value");
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/spaceship|tart/);
    expect(readAnswer(JSON.stringify(raw()).slice(0, -20))).toBeNull();
    expect(readAnswer("")).toBeNull();
    log.mockRestore();
    expect(
      analysisSchema.safeParse({ ...raw(), facts: [{ key: "user_id", value: "1" }] }).success,
    ).toBe(false);
  });
});

describe("what's kept of it", () => {
  it("is limited to the chosen type's details, without empty ones", () => {
    const { details } = finalizeAnalysis(
      raw({
        facts: [
          { key: "servings", value: "8" },
          { key: "address", value: "1 Main St" },
        ],
        ingredients: ["flour", " ", "butter"],
      }),
      given(),
    );
    expect(details).toEqual({ servings: "8", ingredients: ["flour", "butter"] });
  });

  it("has no hard facts that the source doesn't have", () => {
    const shop = given({ text: "Trail Shoe by Peak. Now $129.99. Call 555-0100." });
    const product = (price: string) =>
      finalizeAnalysis(
        raw({
          type: "product",
          facts: [
            { key: "brand", value: "Peak" },
            { key: "price", value: price },
          ],
        }),
        shop,
      ).details;
    expect(product("USD 129.99")).toEqual({ brand: "Peak", price: "USD 129.99" });
    expect(product("$79.00")).toEqual({ brand: "Peak" });

    const place = finalizeAnalysis(
      raw({
        type: "place",
        facts: [
          { key: "latitude", value: "48.8566" },
          { key: "longitude", value: "2.3522" },
          { key: "phone", value: "555-0100" },
        ],
      }),
      shop,
    );
    expect(place.details).toEqual({ phone: "555-0100" });
  });

  it("names no technology that isn't mentioned", () => {
    const { notes } = finalizeAnalysis(
      raw({ type: "website", built_with: ["TypeScript", "Rust", "Node.js"] }),
      given({ basis: "readme", text: "Written in typescript for Node.js 22." }),
    );
    expect(notes.builtWith).toEqual(["TypeScript", "Node.js"]);
  });

  it("is clean: control and bidi characters, markup, lengths, repeats", () => {
    const result = finalizeAnalysis(
      raw({
        title: "Evil\u202Etitle\u0007",
        overview: "word ".repeat(600),
        takeaways: ["- **Rest** the dough", "Rest the dough", ""],
        tags: ["Baking!", "  Desserts ", "baking", "<script>"],
        topics: ["GraphQL", "graphql"],
        confidence: 7,
      }),
      given(),
    );
    expect(result.title).toBe("Eviltitle");
    expect(result.overview!.length).toBeLessThanOrEqual(1000);
    expect(result.overview).toMatch(/word…$/);
    expect(result.takeaways).toEqual(["Rest the dough"]);
    expect(result.suggestedTags).toEqual(["baking", "desserts", "script"]);
    expect(result.topics).toEqual(["GraphQL"]);
    expect(result.confidence).toBe(1);
  });

  it("treats text read from an image as part of the source", () => {
    const result = finalizeAnalysis(
      raw({
        type: "event",
        visible_text: "Jazz night — 2027-03-14",
        facts: [{ key: "start_date", value: "2027-03-14" }],
      }),
      given({ basis: "image" }),
    );
    expect(result.details.start_date).toBe("2027-03-14");
    expect(result.visibleText).toBe("Jazz night — 2027-03-14");
  });
});

describe("moments in a video", () => {
  const sections = [
    { title: "Intro", text: "What it's about.", at: "0:00" },
    { title: "Dough", text: "How it's mixed.", at: "1:30" },
    { title: "Oven", text: "How it's baked.", at: "9:59" },
  ];
  const moments = (input: Partial<AnalysisInput>) =>
    finalizeAnalysis(raw({ sections }), given(input)).notes.sections.map(({ at }) => at);

  it("are only those the model was given", () => {
    const parts = [
      { title: "Intro", at: 0 },
      { title: "Dough", at: 90 },
    ];
    expect(moments({ basis: "description", parts })).toEqual([0, 90, undefined]);
    expect(moments({ basis: "transcript", text: "0:00 hello 1:30 mix 9:59 bake" })).toEqual([
      0, 90, 599,
    ]);
    expect(moments({ basis: "article", text: "0:00 1:30 9:59" })).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("lie within a video it watched", () => {
    const video = { url: "https://www.youtube.com/watch?v=a", seconds: 300 };
    expect(moments({ basis: "video", video })).toEqual([0, 90, undefined]);
  });

  it("go forward", () => {
    const back = [sections[2], sections[1]];
    const { notes } = finalizeAnalysis(raw({ sections: back }), given({ basis: "video" }));
    expect(notes.sections.map(({ at }) => at)).toEqual([599, undefined]);
    // One part alone says nothing the overview doesn't.
    expect(finalizeAnalysis(raw({ sections: [sections[0]] }), given()).notes.sections).toEqual([]);
  });
});
