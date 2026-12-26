import { describe, expect, it } from "vitest";
import { formatDuration } from "@/lib/format";
import { chaptersIn, readNotes, secondsOf } from "./notes";

describe("chapters in a video's description", () => {
  it("are found the way people write them", () => {
    expect(
      chaptersIn(
        [
          "Everything about sourdough. Recorded at 12:30 on Sunday.",
          "",
          "Chapters:",
          "0:00 Intro",
          "(1:05) - The starter",
          "• 04:20 | Kneading https://example.com/tool",
          "1:02:05 Baking & cooling",
        ].join("\n"),
      ),
    ).toEqual([
      { title: "Intro", at: 0 },
      { title: "The starter", at: 65 },
      { title: "Kneading", at: 260 },
      { title: "Baking & cooling", at: 3725 },
    ]);
  });

  it("may give a span, or the moment at the end of the line", () => {
    expect(chaptersIn("00:00 - 01:30 Intro\n01:30 - 04:00 Dough\n04:00 - 09:00 Oven")).toEqual([
      { title: "Intro", at: 0 },
      { title: "Dough", at: 90 },
      { title: "Oven", at: 240 },
    ]);
    expect(chaptersIn("Intro - 0:00\nDough - 1:30\nOven (4:00)").map(({ title }) => title)).toEqual(
      ["Intro", "Dough", "Oven"],
    );
  });

  it("aren't made up from a moment or two, or from times in no order", () => {
    expect(chaptersIn("Doors open 19:00\nStarts 20:30")).toEqual([]);
    expect(chaptersIn("9:00 Breakfast\n3:00 Tea\n2:00 Lunch")).toEqual([]);
    expect(chaptersIn("0:00\n1:00\n2:00\n3:00")).toEqual([]);
  });
});

describe("moments", () => {
  it("read and write the same", () => {
    for (const seconds of [0, 65, 3725, 36_000]) {
      expect(secondsOf(formatDuration(seconds))).toBe(seconds);
    }
    expect(secondsOf("soon")).toBeNull();
    expect(secondsOf("1:75")).toBeNull();
  });
});

describe("stored notes", () => {
  it("come back as they were kept", () => {
    const notes = {
      page: { parts: [{ title: "Intro", at: 0 }], features: ["Fast"] },
      ai: {
        basis: "article" as const,
        partial: true,
        sections: [{ title: "Dough", text: "Mix it.", at: 90 }],
        concepts: [{ name: "Autolyse", meaning: "A rest." }],
        remember: ["78 % water"],
        offers: [],
        builtWith: [],
      },
    };
    expect(readNotes(JSON.parse(JSON.stringify(notes)))).toEqual(notes);
  });

  it("never break a page, whatever is in there", () => {
    expect(readNotes(null)).toEqual({ page: null, ai: null });
    expect(readNotes({ page: [], ai: "text" })).toEqual({ page: null, ai: null });
    expect(readNotes({ page: null, ai: { basis: "gossip" } }).ai).toBeNull();
    const odd = readNotes({
      page: {
        parts: [{ title: " " }, { title: "Kept", at: -4 }, 7],
        features: "Fast",
      },
      ai: { basis: "video", sections: [{ title: "No text" }], concepts: [null] },
    });
    expect(odd.page).toEqual({ parts: [{ title: "Kept" }], features: [] });
    const elsewhere = (address: string) =>
      readNotes({ page: { parts: [], features: [], address }, ai: null }).page?.address;
    expect(elsewhere("https://arxiv.org/html/1706.03762")).toBe(
      "https://arxiv.org/html/1706.03762",
    );
    expect(elsewhere("javascript:alert(1)")).toBeUndefined();
    expect(odd.ai).toMatchObject({ partial: false, sections: [], concepts: [], remember: [] });
  });
});
