import { describe, expect, it } from "vitest";
import { likePhoton, suggestedPlaces, toPlace, type PhotonFeature } from "./photon";

const feature = (
  kind: string,
  type: string,
  name: string,
  rest: Partial<PhotonFeature["properties"]> = {},
  at: [number, number] = [73.8, 15.4],
): PhotonFeature => {
  const [osm_key, osm_value] = kind.split("=");
  return {
    properties: { osm_key, osm_value, type, name, ...rest },
    geometry: { coordinates: at },
  };
};

const shown = (query: string, features: PhotonFeature[]) =>
  suggestedPlaces(query, features).map(({ name, category, city, region }) =>
    [name, category, city, region].filter(Boolean).join(" · "),
  );

describe("places suggested while typing", () => {
  it("offers what people visit, not streets and districts", () => {
    expect(
      shown("colosseum", [
        feature("highway=pedestrian", "street", "Colosseum", { city: "Rome", country: "Italy" }),
        feature("building=amphitheatre", "house", "Colosseum", { city: "Rome", country: "Italy" }),
        feature("boundary=administrative", "district", "Colosseum", { country: "Australia" }),
      ]),
    ).toEqual(["Colosseum · Amphitheatre · Rome · Italy"]);
  });

  it("offers waterfalls and national parks", () => {
    expect(
      shown("niagara", [
        feature("waterway=waterfall", "other", "Niagara Falls", { state: "New York" }),
        feature("waterway=river", "other", "Niagara River", { state: "New York" }),
        feature("boundary=national_park", "other", "Niagara Escarpment", { state: "Ontario" }),
      ]),
    ).toEqual([
      "Niagara Falls · Waterfall · New York",
      "Niagara Escarpment · National park · Ontario",
    ]);
  });

  it("offers whole regions and countries, each said once", () => {
    const india = { country: "India" };
    expect(shown("goa", [feature("place=state", "state", "Goa", india)])).toEqual([
      "Goa · State · India",
    ]);
    expect(
      shown("kerala", [
        feature("boundary=administrative", "state", "Kerala", { state: "Kerala", ...india }),
      ]),
    ).toEqual(["Kerala · State · India"]);
    expect(
      shown("iceland", [feature("place=country", "country", "Iceland", { country: "Iceland" })]),
    ).toEqual(["Iceland · Country"]);
    expect(
      shown("tokyo", [feature("place=province", "city", "Tokyo", { country: "Japan" })]),
    ).toEqual(["Tokyo · City · Japan"]);
  });

  it("tells a sight from a shop with the same name", () => {
    const known = (kind: string) =>
      suggestedPlaces("taj mahal", [feature(kind, "house", "Taj Mahal")])[0].known;
    expect(known("building=yes")).toBe(known("tourism=attraction"));
    expect(known("amenity=restaurant")).toBeLessThan(known("building=yes")!);
    expect(known("tourism=hotel")).toBeLessThan(known("building=yes")!);
  });
});

describe("what Nominatim says", () => {
  it("reads the same as what Photon says", () => {
    expect(
      toPlace(
        likePhoton({
          lat: "27.1750",
          lon: "78.0421",
          osm_type: "way",
          osm_id: 375257537,
          category: "historic",
          type: "tomb",
          addresstype: "historic",
          name: "Taj Mahal",
          address: {
            historic: "Taj Mahal",
            road: "Taj East Gate Road",
            suburb: "Taj Ganj",
            city: "Agra",
            state: "Uttar Pradesh",
            postcode: "282004",
            country: "India",
          },
        }),
      ),
    ).toMatchObject({
      key: "osm:W375257537",
      name: "Taj Mahal",
      category: "Tomb",
      address: "Taj East Gate Road, Taj Ganj, 282004",
      city: "Agra",
      region: "Uttar Pradesh, India",
      lat: 27.175,
      lng: 78.0421,
      osm: "W375257537",
      known: 0.6,
    });
  });

  it("knows a region by what its border surrounds", () => {
    const border = (name: string, addresstype: string, address: Record<string, string>) =>
      toPlace(
        likePhoton({
          lat: "15.3",
          lon: "74.08",
          category: "boundary",
          type: "administrative",
          addresstype,
          name,
          address,
        }),
      );
    expect(border("Goa", "state", { state: "Goa", country: "India" })).toMatchObject({
      category: "State",
      region: "India",
    });
    expect(border("Iceland", "country", { country: "Iceland" })).toMatchObject({
      category: "Country",
      region: null,
    });
    expect(border("North Goa", "county", { state: "Goa", country: "India" })).toBeNull();
  });
});
