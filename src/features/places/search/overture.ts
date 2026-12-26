import "server-only";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { PMTiles, type Source } from "pmtiles";
import { atMost, getJson, HOUR, remember } from "@/lib/server/open-data";
import { categoryLabel, distance, firstPhone, matchScore } from "./query";
import type { FoundPlace, SearchArea } from "./types";

/**
 * Overture Maps (https://overturemaps.org): free, open data on some 90 million
 * businesses and sights, including many small ones OpenStreetMap lacks. It
 * has no search service, but publishes its places as one file of map tiles;
 * only the few tiles around a town are read, and then kept in memory.
 */

const CATALOG = "https://stac.overturemaps.org/catalog.json";
const FILES = "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles";
const ZOOM = 14;
// The file is far away and each connection is slow, so it's read in small
// pieces at once, but not so many that connections start being dropped.
const CHUNK = 64 * 1024;
const MAX_CONNECTIONS = 24;

const withConnection = atMost(MAX_CONNECTIONS);

/** One piece of the file. A connection that fails is tried once more. */
async function readPiece(
  url: string,
  start: number,
  length: number,
  again = true,
): Promise<Uint8Array> {
  try {
    const response = await fetch(url, {
      headers: { Range: `bytes=${start}-${start + length - 1}` },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    // Anything but a part would be the whole 20 GB file.
    if (response.status !== 206) {
      await response.body?.cancel();
      throw new Error(`HTTP ${response.status} from Overture`);
    }
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    if (!again) throw error;
    return readPiece(url, start, length, false);
  }
}

function fileSource(url: string): Source {
  return {
    getKey: () => url,
    async getBytes(offset, length) {
      const pieces: Promise<Uint8Array>[] = [];
      for (let at = 0; at < length; at += CHUNK) {
        const size = Math.min(CHUNK, length - at);
        pieces.push(withConnection(() => readPiece(url, offset + at, size)));
      }
      return { data: await new Blob((await Promise.all(pieces)) as BlobPart[]).arrayBuffer() };
    },
  };
}

/** The current release; old ones are taken down after two months. */
const release = remember<PMTiles>("overture-release", 1, 12 * HOUR);
const openFile = () =>
  release("latest", async () => {
    const { latest } = await getJson<{ latest?: string }>(CATALOG);
    if (!latest || !/^\d{4}-\d{2}-\d{2}\.\d+$/.test(latest)) throw new Error("No Overture release");
    return new PMTiles(fileSource(`${FILES}/${latest}/places.pmtiles`));
  });

interface TilePlace {
  id: string;
  name: string;
  category: string | null;
  address: string | null;
  postcode: string | null;
  locality: string | null;
  phone: string | null;
  website: string | null;
  lat: number;
  lng: number;
}

/** Nested values are stored as JSON text. */
function parse<T>(value: unknown): T | null {
  try {
    return typeof value === "string" ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}

const clean = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim() : null;

const IN_TOWN_METERS = 2500;

/** Below this, Overture itself doubts the place exists. */
const MIN_CONFIDENCE = 0.3;

const tiles = remember<TilePlace[]>("overture-tiles", 60, 24 * HOUR);
const readTile = (x: number, y: number) =>
  tiles(`${x}/${y}`, async () => {
    const tile = await (await openFile()).getZxy(ZOOM, x, y);
    if (!tile) return [];
    const layer = new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers.place;
    const places: TilePlace[] = [];
    for (let i = 0; i < (layer?.length ?? 0); i += 1) {
      const feature = layer.feature(i);
      const p = feature.properties;
      const name = clean(p["@name"]);
      const { geometry } = feature.toGeoJSON(x, y, ZOOM);
      if (!name || geometry.type !== "Point" || Number(p.confidence) < MIN_CONFIDENCE) continue;
      const address = parse<Record<string, unknown>[]>(p.addresses)?.[0];
      places.push({
        id: String(p.id),
        name,
        category: categoryLabel(
          parse<{ primary?: string }>(p.taxonomy)?.primary ?? clean(p.basic_category),
        ),
        address: clean(address?.freeform),
        postcode: clean(address?.postcode),
        locality: clean(address?.locality),
        phone: firstPhone(clean(parse<unknown[]>(p.phones)?.[0])),
        website: clean(parse<unknown[]>(p.websites)?.[0]),
        lng: geometry.coordinates[0],
        lat: geometry.coordinates[1],
      });
    }
    return places;
  });

/** The four tiles around a spot: about 2 to 4 km in each direction. */
export function tilesAround({ lat, lng }: { lat: number; lng: number }) {
  const n = 2 ** ZOOM;
  const fx = ((lng + 180) / 360) * n;
  const fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const [x, y] = [Math.floor(fx), Math.floor(fy)];
  const [dx, dy] = [fx - x < 0.5 ? -1 : 1, fy - y < 0.5 ? -1 : 1];
  return [
    [x, y],
    [x + dx, y],
    [x, y + dy],
    [x + dx, y + dy],
  ]
    .map(([tx, ty]) => [(tx + n) % n, ty] as const)
    .filter(([, ty]) => ty >= 0 && ty < n);
}

export async function searchOverture(name: string, area: SearchArea): Promise<FoundPlace[]> {
  const read = await Promise.allSettled(tilesAround(area).map(([x, y]) => readTile(x, y)));
  const places = read.flatMap((tile) => (tile.status === "fulfilled" ? tile.value : []));
  const failure = read.find((tile) => tile.status === "rejected");
  if (failure && !places.length) throw failure.reason;
  return places.flatMap((place) => {
    const score = matchScore(name, place.name, place.category);
    if (!score) return [];
    return [
      {
        key: `overture:${place.id}`,
        name: place.name,
        category: place.category,
        address: [place.address, place.postcode].filter(Boolean).join(", ") || null,
        // The data often names only a district, so near its center the town
        // that was searched is the better answer.
        city: distance(place, area) < IN_TOWN_METERS ? area.name : place.locality,
        region: area.region || null,
        lat: place.lat,
        lng: place.lng,
        phone: place.phone,
        website: place.website,
        hours: null,
        osm: null,
        score,
      },
    ];
  });
}
