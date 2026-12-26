import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NominatimPlace, PhotonFeature } from "./photon";

/** What each service answers; no test asks them anything. */
const answers = vi.hoisted(() => ({
  photon: null as null | ((asked: URLSearchParams) => unknown[]),
  nominatim: (() => []) as (asked: URLSearchParams) => unknown[],
  asked: [] as string[],
}));
vi.mock("@/lib/server/open-data", async (original) => ({
  ...(await original<typeof import("@/lib/server/open-data")>()),
  getJson: async (address: string) => {
    const { hostname, searchParams } = new URL(address);
    const service = hostname.startsWith("photon") ? "photon" : "nominatim";
    answers.asked.push(`${service}: ${searchParams.get("q")}`);
    if (service === "nominatim") return answers.nominatim(searchParams);
    if (!answers.photon) throw new Error("connect timed out");
    return { features: answers.photon(searchParams) };
  },
}));

const cafe: NominatimPlace = {
  lat: "18.9227",
  lon: "72.8317",
  osm_type: "node",
  osm_id: 2438054571,
  category: "amenity",
  type: "restaurant",
  addresstype: "amenity",
  name: "Leopold Cafe",
  address: { road: "Nanabhai Moos Marg", city: "Mumbai", state: "Maharashtra", country: "India" },
};
const town: PhotonFeature = {
  properties: {
    osm_key: "place",
    osm_value: "city",
    type: "city",
    name: "Mumbai",
    country: "India",
  },
  geometry: { coordinates: [72.88, 19.07] },
};
const asPhoton: PhotonFeature = {
  properties: { osm_key: "amenity", osm_value: "restaurant", type: "house", name: "Leopold Cafe" },
  geometry: { coordinates: [72.8317, 18.9227] },
};

/** Each test starts with nothing remembered. */
async function searching(query: string) {
  const { readQuery, searchOsm } = await import("./osm");
  const run = readQuery(query).then(async (reading) => ({
    reading,
    places: await searchOsm(query, reading.name, reading.areas[0] ?? null),
  }));
  run.catch(() => {});
  await vi.advanceTimersByTimeAsync(20_000);
  return run;
}

describe("looking closely for a place", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("keepsakeRemembers", new Map());
    vi.useFakeTimers();
    answers.asked = [];
    answers.photon = null;
    answers.nominatim = () => [];
  });
  afterEach(() => void vi.useRealTimers());

  it("looks around the town that's named", async () => {
    answers.photon = (asked) => {
      if (asked.has("layer")) return asked.get("q") === "mumbai" ? [town] : [];
      return asked.has("lat") ? [asPhoton] : [];
    };
    const { reading, places } = await searching("leopold cafe mumbai");
    expect(reading).toMatchObject({ name: "leopold cafe", areas: [{ name: "Mumbai" }] });
    expect(places.map(({ name }) => name)).toEqual(["Leopold Cafe"]);
  });

  it("manages without Photon, in one question where that's enough", async () => {
    answers.nominatim = (asked) => (asked.get("q") === "leopold cafe mumbai" ? [cafe] : []);
    const { places } = await searching("leopold cafe mumbai");
    expect(places).toMatchObject([{ name: "Leopold Cafe", city: "Mumbai", osm: "N2438054571" }]);
    expect(answers.asked.filter((one) => one.startsWith("nominatim"))).toEqual([
      "nominatim: leopold cafe mumbai",
    ]);
  });

  it("leaves Photon alone for a while once it didn't answer", async () => {
    await searching("taj mahal");
    answers.asked = [];
    await searching("red fort");
    expect(answers.asked.some((one) => one.startsWith("photon"))).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    await searching("amber fort");
    expect(answers.asked.some((one) => one.startsWith("photon"))).toBe(true);
  });

  it("finds the town without Photon when the whole search finds nothing", async () => {
    answers.nominatim = (asked) =>
      asked.get("q") === "mumbai"
        ? [{ lat: "19.07", lon: "72.88", addresstype: "city", name: "Mumbai", address: {} }]
        : asked.has("viewbox")
          ? [cafe]
          : [];
    const { reading, places } = await searching("leopold cafe mumbai");
    expect(reading).toMatchObject({ name: "leopold cafe", areas: [{ name: "Mumbai" }] });
    expect(places.map(({ name }) => name)).toEqual(["Leopold Cafe"]);
  });
});
