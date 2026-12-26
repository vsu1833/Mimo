import { describe, expect, it } from "vitest";
import {
  categoryLabel,
  distance,
  firstPhone,
  matchScore,
  maybeArea,
  mergePlaces,
  namesArea,
  splitQuery,
} from "./query";
import type { FoundPlace } from "./types";

const area = (name: string, region: string) => ({ name, region, lat: 0, lng: 0 });

const place = (values: Partial<FoundPlace>): FoundPlace => ({
  key: "a",
  name: "Eater's Den",
  category: null,
  address: null,
  city: null,
  region: null,
  lat: 15.39663,
  lng: 73.81154,
  phone: null,
  website: null,
  hours: null,
  osm: null,
  score: 1,
  ...values,
});

describe("reading a place search", () => {
  it("splits it where the person did", () => {
    expect(splitQuery("Eater's Den, Vasco da Gama, Goa")).toEqual([
      { name: "Eater's Den", area: "Vasco da Gama, Goa" },
    ]);
    expect(splitQuery("eaters den in vasco")).toEqual([{ name: "eaters den", area: "vasco" }]);
  });

  it("otherwise tries each ending, longest first, always leaving a name", () => {
    expect(splitQuery("eaters den vasco goa").map((split) => split.area)).toEqual([
      "den vasco goa",
      "vasco goa",
      "goa",
    ]);
    expect(splitQuery("Louvre")).toEqual([]);
  });

  it("knows a town from words that merely contain one", () => {
    const vasco = area("Vasco", "Goa, India");
    expect(namesArea("vasco da gama goa", vasco)).toBe(true);
    expect(namesArea("den vasco da gama goa", vasco)).toBe(false);
    expect(namesArea("den", area("Den Haag", "Netherlands"))).toBe(false);
    expect(namesArea("vasco da gama", vasco)).toBe(false);
    expect(maybeArea("vasco da gama", vasco)).toBe(true);
    expect(maybeArea("da gama vasco", vasco)).toBe(false);
  });
});

describe("matching places", () => {
  it("ignores apostrophes, accents, case, plurals and words like restaurant", () => {
    expect(matchScore("eaters den", "Eater's Den", null)).toBe(1);
    expect(matchScore("eaters den restaurant", "Eater's Den", null)).toBe(1);
    expect(matchScore("cafe lumen", "Café Lumen", null)).toBe(1);
    expect(matchScore("eater den", "Eater's Den", null)).toBeGreaterThan(0.9);
  });

  it("forgives a typo in a longer word, but needs every word", () => {
    expect(matchScore("britos", "Britto's", null)).toBeGreaterThan(0.5);
    expect(matchScore("eaters den", "Bears Den", null)).toBe(0);
    expect(matchScore("eaters den", "Golden Eaters", null)).toBe(0);
  });

  it("finds kinds of places, below ones with the name", () => {
    const kind = matchScore("pizza", "Luigi's", "Pizza restaurant");
    expect(kind).toBeGreaterThan(0);
    expect(matchScore("pizza", "Pizza Hut", null)).toBeGreaterThan(kind);
  });

  it("shows a place both sources know once, with what each knows", () => {
    const merged = mergePlaces(
      [place({ key: "overture", phone: "+919028371714", score: 0.9 })],
      [
        place({ key: "osm", name: "Eaters den", hours: "12:00-23:00", osm: "N1", lat: 15.3967 }),
        place({ key: "far", lat: 15.5 }),
      ],
    );
    expect(merged.map((found) => found.key)).toEqual(["overture", "far"]);
    expect(merged[0]).toMatchObject({
      name: "Eater's Den",
      phone: "+919028371714",
      hours: "12:00-23:00",
      osm: "N1",
      score: 1,
    });
  });
});

describe("tidying what the sources say", () => {
  it("writes categories as words", () => {
    expect(categoryLabel("indian_restaurant")).toBe("Indian restaurant");
    expect(categoryLabel("yes")).toBeNull();
    expect(categoryLabel(undefined)).toBeNull();
  });

  it("keeps the first phone number that can be saved", () => {
    expect(firstPhone("+91 832 251 0000; +91 832 251 0001")).toBe("+91 832 251 0000");
    expect(firstPhone("ask at the desk")).toBeNull();
    expect(firstPhone(null)).toBeNull();
  });

  it("measures distances in meters", () => {
    expect(distance({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111_195, -2);
  });
});
