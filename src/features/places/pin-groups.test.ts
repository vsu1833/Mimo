import { describe, expect, it } from "vitest";
import { toCoordinates } from "./location";
import { groupPins, isUnder } from "./pin-groups";

const lisbon = { id: "lisbon", lat: 38.7139, lng: -9.1394 };
const nextDoor = { id: "next-door", lat: 38.714, lng: -9.1393 };
const sameSpot = { id: "same-spot", lat: 38.7139, lng: -9.1394 };
const goa = { id: "goa", lat: 15.2993, lng: 74.124 };
const ids = (groups: { id: string }[][]) => groups.map((group) => group.map((p) => p.id));

describe("isUnder", () => {
  // As measured on a phone: the card opens below the screen, which ends at 844.
  const card = { left: 28, top: 847, right: 362, bottom: 1034 };
  const pin = (x: number, y: number) => ({
    left: x - 14,
    right: x + 14,
    top: y - 18,
    bottom: y + 18,
  });

  it("notices a pin behind the card, also below the screen", () => {
    expect(isUnder(card, pin(195, 1000))).toBe(true);
  });

  it("leaves a pin that can be seen where it is", () => {
    expect(isUnder(card, pin(195, 780))).toBe(false);
    expect(isUnder(card, pin(376, 1000))).toBe(false);
  });
});

describe("groupPins", () => {
  it("joins pins that would cover each other, and splits them when zoomed in", () => {
    expect(ids(groupPins([lisbon, nextDoor, goa], 8))).toEqual([["lisbon", "next-door"], ["goa"]]);
    expect(ids(groupPins([lisbon, nextDoor, goa], 20))).toEqual([
      ["lisbon"],
      ["next-door"],
      ["goa"],
    ]);
  });

  it("keeps places at one spot together however far in", () => {
    expect(ids(groupPins([lisbon, sameSpot], 22))).toEqual([["lisbon", "same-spot"]]);
  });

  it("always shows the selected place on its own", () => {
    expect(ids(groupPins([lisbon, sameSpot, nextDoor], 8, "same-spot"))).toEqual([
      ["lisbon", "next-door"],
      ["same-spot"],
    ]);
  });

  it("puts every place in exactly one group", () => {
    const places = Array.from({ length: 200 }, (_, index) => ({
      id: String(index),
      lat: Math.sin(index) * 80,
      lng: Math.cos(index * 7) * 170,
    }));
    for (const zoom of [0, 3, 9]) {
      expect(ids(groupPins(places, zoom)).flat().sort()).toEqual(places.map((p) => p.id).sort());
    }
  });
});

describe("toCoordinates", () => {
  it("accepts real locations only", () => {
    expect(toCoordinates(38.7, -9.1)).toEqual({ lat: 38.7, lng: -9.1 });
    expect(toCoordinates(-90, 180)).toEqual({ lat: -90, lng: 180 });
    for (const [lat, lng] of [
      [null, null],
      [38.7, null],
      [91, 0],
      [0, 181],
      [0, 0],
      [Number.NaN, 5],
      [Infinity, 5],
    ]) {
      expect(toCoordinates(lat, lng), `${lat},${lng}`).toBeNull();
    }
  });
});
