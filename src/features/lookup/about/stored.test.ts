import { describe, expect, it } from "vitest";
import { checkAbout, readKnownAbout } from "./stored";
import { NOTHING_KNOWN, type About } from "./types";

const about: About = {
  ...NOTHING_KNOWN,
  released: "2001-07-20",
  minutes: 125,
  scores: [{ by: "IMDb", score: "8.6" }],
  services: [{ name: "Netflix", url: "https://www.netflix.com/title/60023642" }],
  trailers: [{ id: "ByXuk9QqQkk", name: "Trailer" }],
  people: [{ name: "Rumi Hiiragi", role: "Chihiro (voice)", photo: null, url: null }],
};
const at = "2026-12-01T10:00:00.000Z";
const later = (days: number) => Date.parse(at) + days * 24 * 60 * 60 * 1000;

describe("what's kept about a work", () => {
  it("comes back as it was", () => {
    const kept = JSON.parse(JSON.stringify({ key: "movie:x", at, about })) as unknown;
    expect(readKnownAbout(kept, later(1))).toEqual({ key: "movie:x", about, old: false });
  });

  it("is asked for again after a month", () => {
    expect(readKnownAbout({ key: "k", at, about }, later(29))?.old).toBe(false);
    expect(readKnownAbout({ key: "k", at, about }, later(31))?.old).toBe(true);
  });

  it("is nothing when it can't be understood", () => {
    for (const value of [
      null,
      undefined,
      "",
      {},
      { key: "k", about },
      { key: "k", at: "x", about },
    ]) {
      expect(readKnownAbout(value)).toBeNull();
    }
  });

  it("loses only what doesn't hold up", () => {
    const odd = {
      released: "July 2001",
      minutes: -5,
      network: "",
      scores: "8.6",
      services: [
        ...about.services,
        { name: "Elsewhere", url: "javascript:alert(1)" },
        { name: "Unsafe", url: "http://example.org/watch" },
        { url: "https://example.org/no-name" },
      ],
      trailers: [...about.trailers, { id: "../../etc", name: "Trailer" }],
      people: [
        { name: "Miyu Irino", role: 7, photo: "data:image/png;base64,AAAA", url: "/p/1" },
        { role: "Nobody" },
      ],
      scene: { url: "https://example.org/a.jpg", width: 0, height: 9 },
    };
    expect(checkAbout(odd as unknown as About)).toEqual({
      ...NOTHING_KNOWN,
      services: about.services,
      trailers: about.trailers,
      people: [{ name: "Miyu Irino", role: null, photo: null, url: null }],
    });
  });

  it("stays short, whatever a source says", () => {
    const crowd = Array.from({ length: 200 }, (_, i) => ({ ...about.people[0], name: `No. ${i}` }));
    const { people, links } = checkAbout({
      ...about,
      people: crowd,
      links: [{ name: "Long", url: `https://example.org/${"a".repeat(3000)}` }],
    });
    expect(people).toHaveLength(24);
    expect(links).toEqual([]);
  });
});
