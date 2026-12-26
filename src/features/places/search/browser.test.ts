import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { placesMeant } from "./browser";

const json = (body: unknown) => new Response(JSON.stringify(body));
const tower = {
  properties: { osm_key: "man_made", osm_value: "tower", type: "house", name: "Eiffel Tower" },
  geometry: { coordinates: [2.2945, 48.8583] },
};

describe("a place whose name was misspelt", () => {
  let asked: string[] = [];
  let titles: string[] = [];
  beforeEach(() => {
    asked = [];
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("fetch", async (address: URL) => {
      if (address.hostname === "en.wikipedia.org") return json(["", titles]);
      asked.push(address.searchParams.get("q")!);
      return json({ features: [tower] });
    });
  });
  afterEach(() => void vi.unstubAllGlobals());
  const meant = (query: string) => placesMeant(query, new AbortController().signal);

  it("is looked up by its right name", async () => {
    titles = ["Eiffel Tower", "Eiffel Tower (Paris, Tennessee)"];
    expect(await meant("eifel tower")).toMatchObject([{ name: "Eiffel Tower" }]);
    expect(asked).toEqual(["Eiffel Tower"]);
  });

  it("isn't taken for something else", async () => {
    titles = ["Eiffel Tower (Paris, Tennessee)", "Marina Bay"];
    expect(await meant("eifel tower paris")).toEqual([]);
    expect(await meant("marina bay")).toEqual([]);
    expect(await meant("marina cafe")).toEqual([]);
    expect(asked).toEqual([]);
  });
});
