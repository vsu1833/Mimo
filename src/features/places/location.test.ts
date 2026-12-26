import { describe, expect, it } from "vitest";

import {
  directionsUrl,
  placeArea,
  placeCoordinates,
  placeGroup,
  telHref,
  websiteHref,
} from "./location";

describe("place locations", () => {
  it("only uses saved, valid coordinates", () => {
    expect(placeCoordinates({ latitude: "38.71", longitude: "-9.14" })).toEqual({
      lat: 38.71,
      lng: -9.14,
    });
    expect(placeCoordinates({ latitude: "38.71" })).toBeNull();
    expect(placeCoordinates({ latitude: "0", longitude: "0" })).toBeNull();
    expect(placeCoordinates({ latitude: "95", longitude: "1" })).toBeNull();
  });

  it("builds directions from coordinates, else the saved address", () => {
    expect(directionsUrl("Lua", { latitude: "38.71", longitude: "-9.14" })).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=38.71%2C-9.14",
    );
    expect(directionsUrl("Lua", { address: "Rua A 1", city: "Lisbon" })).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=Lua%2C%20Rua%20A%201%2C%20Lisbon",
    );
    // A name alone isn't enough to route to reliably.
    expect(directionsUrl("Lua", {})).toBeNull();
  });

  it("makes call and website links only from usable values", () => {
    expect(telHref("+351 21 000 0000")).toBe("tel:+351210000000");
    expect(telHref("12")).toBeNull();
    expect(websiteHref("https://lua.example")).toBe("https://lua.example");
    expect(websiteHref("javascript:alert(1)")).toBeNull();
  });

  it("groups categories and joins the area", () => {
    expect(placeGroup("Italian restaurant")).toBe("eat");
    expect(placeGroup("Boutique hotel")).toBe("stay");
    expect(placeGroup("Museum")).toBe("see");
    expect(placeGroup("Record shop")).toBe("shop");
    expect(placeGroup(null)).toBe("other");
    expect(placeArea({ city: "Lisbon", region: "Portugal" })).toBe("Lisbon, Portugal");
    expect(placeArea({})).toBeNull();
  });
});
