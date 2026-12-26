import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  adminClient,
  anonClient,
  deleteUser,
  makePng,
  signedInUser,
  uniqueUsername,
} from "./helpers";

/**
 * Stage 15: Community Maps and shared locations against the local database as
 * real users. The app's own data functions and actions run here; only the
 * request context is stubbed. "Public" always means the signed-out key.
 */

const session = vi.hoisted(() => ({
  user: null as { id: string; client: unknown } | null,
}));

vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirected to login");
  },
  unstable_rethrow: () => {},
}));
vi.mock("@/lib/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "http://localhost:3001" },
  getSupabaseConfig: () => ({ url: process.env.TEST_SUPABASE_URL!, publishableKey: "unused" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => session.user?.client ?? anonClient(),
  createAnonymousClient: async () => anonClient(),
}));
vi.mock("@/features/profile/data", () => ({
  getSessionUser: async () => session.user,
  getViewer: async () => session.user && { id: session.user.id, onboarded: true, interests: [] },
}));

const actions = await import("@/features/maps/actions");
const data = await import("@/features/maps/data");
const sharing = await import("@/features/publishing/location-actions");
const publishing = await import("@/features/publishing/data");

type User = Awaited<ReturnType<typeof signedInUser>> & { username: string };

const WORD = `zm${randomUUID().replace(/-/g, "").slice(0, 8)}`;
const NOTE = `secret-note-${WORD}`;
const ADDRESS = `secret street ${WORD}`;
/** The pin on Ava's private saved place. Must never be public. */
const PRIVATE = { lat: 12.34567, lng: -7.65432 };
/** The spot she chooses to share. */
const SHARED = { lat: 15.49123, lng: 73.81876 };

let ava: User;
let ben: User;
let cleo: User;
/** Published from Ava's private save. */
let cafe: string;
let beach: string;
/** Ben's. */
let bar: string;
let book: string;
let unpublished: string;

const as = (user: { id: string; client: unknown } | null) => {
  session.user = user;
};

async function onboard(label: string, name: string): Promise<User> {
  const user = await signedInUser(label);
  const username = uniqueUsername(label.replace(/-/g, "_"));
  const { error } = await user.client
    .from("profiles")
    .update({ username, display_name: name, onboarded_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) throw error;
  return { ...user, username };
}

async function publish(user: User, values: Record<string, unknown>) {
  const { data: row, error } = await user.client
    .from("publications")
    .insert({ type: "place", title: "Untitled", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return row.id;
}

const setStatus = async (user: User, id: string, status: "published" | "unpublished") => {
  const { error } = await user.client.from("publications").update({ status }).eq("id", id);
  if (error) throw error;
};

interface MapSpec {
  title?: string;
  category?: "food" | "beaches" | "nature";
  destination?: string;
  places: string[];
  live?: boolean;
}

const entriesOf = (places: string[], sectionId: string | null = null) =>
  places.map((publicationId) => ({ id: randomUUID(), publicationId, sectionId, note: null }));

async function makeMap(user: User, spec: MapSpec) {
  as(user);
  const info = {
    title: spec.title ?? `Map ${WORD}`,
    description: `About ${WORD}`,
    category: spec.category ?? ("food" as const),
    destination: spec.destination ?? "",
  };
  const created = await actions.createMap(info);
  if (!created.ok) throw new Error(created.error);
  const saved = await actions.saveMap(created.id, {
    ...info,
    revision: 1,
    sections: [],
    entries: entriesOf(spec.places),
  });
  if (!saved.ok) throw new Error(saved.error);
  if (spec.live !== false) {
    const live = await actions.setMapStatus(created.id, "published");
    if (!live.ok) throw new Error(live.error);
  }
  return saved.map;
}

/** Everything the signed-out public can read about maps and places. */
async function publicDump() {
  const anon = anonClient();
  const [places, maps, groups, entries, recommendations, found] = await Promise.all([
    anon.from("public_places").select("*").in("author_username", [ava.username, ben.username]),
    anon.from("public_maps").select("*").in("author_username", [ava.username, ben.username]),
    anon.from("public_map_groups").select("*"),
    anon.from("public_map_entries").select("*").in("author_username", [ava.username, ben.username]),
    anon
      .from("public_recommendations")
      .select("*")
      .in("author_username", [ava.username, ben.username]),
    anon.rpc("discover_maps", { p_limit: 60 }),
  ]);
  for (const result of [places, maps, groups, entries, recommendations, found]) {
    if (result.error) throw result.error;
  }
  return JSON.stringify([places, maps, groups, entries, recommendations, found].map((r) => r.data));
}

beforeAll(async () => {
  [ava, ben, cleo] = await Promise.all([
    onboard("mp-ava", "Ava Maps"),
    onboard("mp-ben", "Ben Maps"),
    onboard("mp-cleo", "Cleo Maps"),
  ]);
  const { data: item, error } = await ava.client
    .from("items")
    .insert({
      type: "place",
      title: `Private café ${WORD}`,
      notes: NOTE,
      metadata: {
        details: {
          latitude: String(PRIVATE.lat),
          longitude: String(PRIVATE.lng),
          address: ADDRESS,
        },
      },
    })
    .select("id")
    .single();
  if (error) throw error;
  cafe = await publish(ava, {
    item_id: item.id,
    title: `Café Aurora ${WORD}`,
    details: { place_category: "Café", city: "Panaji" },
  });
  beach = await publish(ava, { title: `Quiet Beach ${WORD}` });
  bar = await publish(ben, { title: `Ben's Bar ${WORD}` });
  book = await publish(ben, { type: "book", title: `A Book ${WORD}` });
  unpublished = await publish(ben, { title: `Hidden Place ${WORD}` });
  await setStatus(ben, unpublished, "unpublished");
});

afterAll(async () => {
  for (const user of [ava, ben, cleo]) if (user) await deleteUser(user.id);
});

describe("sharing where a place is", () => {
  it("is off by default, whatever the private save says", async () => {
    as(null);
    expect(await publishing.getSharedLocation(cafe)).toBeNull();
    const { data: row } = await anonClient()
      .from("public_places")
      .select("latitude, longitude")
      .eq("id", cafe)
      .single();
    expect(row).toEqual({ latitude: null, longitude: null });
    const { count } = await ava.client
      .from("publication_locations")
      .select("*", { count: "exact", head: true });
    expect(count).toBe(0);
  });

  it("shows the private pin to its owner alone, as a suggestion", async () => {
    as(ava);
    const mine = await sharing.loadLocationSharing(cafe);
    expect(mine).toMatchObject({ ok: true, sharing: { shared: null, saved: PRIVATE } });
    as(ben);
    const theirs = await sharing.loadLocationSharing(cafe);
    expect(theirs.ok).toBe(false);
    expect(JSON.stringify(theirs)).not.toContain(String(PRIVATE.lat));
    // Looking at it shared nothing.
    expect(await publishing.getSharedLocation(cafe)).toBeNull();
  });

  it("can't be turned on by anyone but the owner", async () => {
    as(ben);
    expect((await sharing.shareLocation(cafe, SHARED)).ok).toBe(false);
    const direct = await ben.client.rpc("share_place_location", {
      p_publication_id: cafe,
      p_latitude: 1,
      p_longitude: 1,
    });
    expect(direct.error?.code).toBe("P0002");
    const anonymous = await anonClient().rpc("share_place_location", {
      p_publication_id: cafe,
      p_latitude: 1,
      p_longitude: 1,
    });
    expect(anonymous.error?.code).toBe("42501");
    // Nor by writing the table directly, even for one's own.
    for (const [user, id] of [
      [ben, cafe],
      [ben, bar],
      [ava, cafe],
    ] as const) {
      const { error } = await user.client.from("publication_locations").insert({
        publication_id: id,
        user_id: user.id,
        latitude: 1,
        longitude: 1,
      });
      expect(error?.code).toBe("42501");
    }
    as(null);
    expect(await publishing.getSharedLocation(cafe)).toBeNull();
  });

  it("takes real spots and places only", async () => {
    as(ava);
    for (const spot of [
      { lat: 91, lng: 0 },
      { lat: 0, lng: 0 },
      { lat: Number.NaN, lng: 1 },
      { lat: "15" as never, lng: 73 },
    ]) {
      expect((await sharing.shareLocation(cafe, spot)).ok).toBe(false);
    }
    const nan = await ava.client.rpc("share_place_location", {
      p_publication_id: cafe,
      p_latitude: "NaN" as never,
      p_longitude: 5,
    });
    expect(nan.error).not.toBeNull();
    as(ben);
    expect((await sharing.shareLocation(book, SHARED)).ok).toBe(false);
  });

  it("makes exactly the chosen spot public, and lets the owner move it", async () => {
    as(ava);
    expect((await sharing.shareLocation(cafe, { lat: 1.5, lng: 2.5 })).ok).toBe(true);
    expect((await sharing.shareLocation(cafe, SHARED)).ok).toBe(true);
    as(null);
    expect(await publishing.getSharedLocation(cafe)).toEqual(SHARED);
    const dump = await publicDump();
    expect(dump).toContain(String(SHARED.lat));
    expect(dump).not.toContain(String(PRIVATE.lat));
    expect(dump).not.toContain(String(PRIVATE.lng));
  });

  it("can't be moved or withdrawn by someone else", async () => {
    as(ben);
    expect((await sharing.shareLocation(cafe, { lat: 1, lng: 1 })).ok).toBe(false);
    await sharing.stopSharingLocation(cafe);
    const { data: rows } = await ben.client.from("publication_locations").select("*");
    expect(rows).toEqual([]);
    as(null);
    expect(await publishing.getSharedLocation(cafe)).toEqual(SHARED);
  });

  it("isn't public while the recommendation is unpublished", async () => {
    await setStatus(ava, cafe, "unpublished");
    expect(await publishing.getSharedLocation(cafe)).toBeNull();
    expect(await publicDump()).not.toContain(String(SHARED.lat));
    await setStatus(ava, cafe, "published");
    expect(await publishing.getSharedLocation(cafe)).toEqual(SHARED);
  });
});

describe("making a map", () => {
  it("starts as a draft only its owner can see", async () => {
    const map = await makeMap(ava, { places: [cafe], live: false });
    expect(map.status).toBe("unpublished");
    as(null);
    expect(await data.getPublicMap(map.slug)).toBeNull();
    as(ben);
    expect(await data.getOwnMap(map.id)).toBeNull();
    expect((await data.listOwnMaps()).some((m) => m.id === map.id)).toBe(false);
    for (const client of [ben.client, anonClient()]) {
      for (const table of ["community_maps", "map_groups", "map_entries"] as const) {
        const { data: rows } = await client.from(table).select("*").eq("user_id", ava.id);
        expect(rows ?? []).toEqual([]);
      }
    }
    as(ava);
    expect((await actions.deleteMap(map.id)).ok).toBe(true);
  });

  it("needs an account", async () => {
    as(null);
    await expect(
      actions.createMap({ title: "X", description: "", category: "food", destination: "" }),
    ).rejects.toThrow("redirected");
  });

  it("keeps groups, notes and order", async () => {
    as(ava);
    const map = await makeMap(ava, { places: [cafe], live: false });
    const [sea, town] = [randomUUID(), randomUUID()];
    const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
    const base = {
      title: "Café crawl",
      description: "",
      category: "food" as const,
      destination: "Goa, India",
    };
    const saved = await actions.saveMap(map.id, {
      ...base,
      revision: map.revision,
      sections: [
        { id: sea, title: "By the sea", description: "Salty" },
        { id: town, title: "In town", description: null },
      ],
      entries: [
        { id: first, publicationId: bar, sectionId: null, note: "Start here" },
        { id: second, publicationId: beach, sectionId: sea, note: null },
        { id: third, publicationId: cafe, sectionId: town, note: null },
      ],
    });
    if (!saved.ok) throw new Error(saved.error);
    expect(saved.map.sections.map((s) => s.title)).toEqual(["By the sea", "In town"]);
    expect(saved.map.entries.map((e) => [e.id, e.sectionId, e.note])).toEqual([
      [first, null, "Start here"],
      [second, sea, null],
      [third, town, null],
    ]);
    // Swapped groups, one place moved out, one removed.
    const again = await actions.saveMap(map.id, {
      ...base,
      revision: saved.map.revision,
      sections: [
        { id: town, title: "In town", description: null },
        { id: sea, title: "By the sea", description: null },
      ],
      entries: [
        { id: third, publicationId: cafe, sectionId: null, note: null },
        { id: second, publicationId: beach, sectionId: sea, note: null },
      ],
    });
    if (!again.ok) throw new Error(again.error);
    expect(again.map.sections.map((s) => s.id)).toEqual([town, sea]);
    expect(again.map.entries.map((e) => [e.id, e.sectionId])).toEqual([
      [third, null],
      [second, sea],
    ]);
    // An editor left open on the older version can't overwrite it.
    const stale = await actions.saveMap(map.id, {
      ...base,
      revision: saved.map.revision,
      sections: [],
      entries: [],
    });
    expect(stale).toMatchObject({ ok: false, conflict: true });
    await actions.deleteMap(map.id);
  });

  it("takes only published places, once each", async () => {
    const map = await makeMap(ava, { places: [cafe], live: false });
    const save = (places: string[]) =>
      actions.saveMap(map.id, {
        title: "T",
        description: "",
        category: "food",
        destination: "",
        revision: map.revision,
        sections: [],
        entries: entriesOf(places),
      });
    for (const forged of [unpublished, book, randomUUID()]) {
      expect((await save([forged])).ok, forged).toBe(false);
    }
    expect((await save([bar, bar])).ok).toBe(false);
    // The failed saves changed nothing.
    const now = await data.getOwnMap(map.id);
    expect(now?.entries.map((e) => e.publicationId)).toEqual([cafe]);
    // Clients can't write entries or a map's text around `save_map`.
    const entry = await ava.client.from("map_entries").insert({
      id: randomUUID(),
      map_id: map.id,
      user_id: ava.id,
      publication_id: unpublished,
      position: 9,
    });
    expect(entry.error?.code).toBe("42501");
    const renamed = await ava.client
      .from("community_maps")
      .update({ title: "Sneaky" } as never)
      .eq("id", map.id);
    expect(renamed.error?.code).toBe("42501");
    await actions.deleteMap(map.id);
  });

  it("can't be published empty, or changed by anyone else", async () => {
    const map = await makeMap(ava, { places: [], live: false });
    expect(await actions.setMapStatus(map.id, "published")).toMatchObject({ ok: false });
    as(ben);
    expect((await actions.setMapStatus(map.id, "published")).ok).toBe(false);
    expect((await actions.deleteMap(map.id)).ok).toBe(false);
    expect((await actions.setMapCover(map.id, { kind: "auto" })).ok).toBe(false);
    expect(
      (
        await actions.saveMap(map.id, {
          title: "Mine now",
          description: "",
          category: "food",
          destination: "",
          revision: map.revision,
          sections: [],
          entries: [],
        })
      ).ok,
    ).toBe(false);
    as(ava);
    expect((await data.getOwnMap(map.id))?.title).toBe(map.title);
    await actions.deleteMap(map.id);
  });

  it("goes live, comes down and is deleted without touching the places", async () => {
    const map = await makeMap(ava, { places: [cafe, bar] });
    as(null);
    expect((await data.getPublicMap(map.slug))?.title).toBe(map.title);
    as(ava);
    await actions.setMapStatus(map.id, "unpublished");
    as(null);
    expect(await data.getPublicMap(map.slug)).toBeNull();
    const { data: left } = await anonClient()
      .from("public_map_entries")
      .select("entry_id")
      .eq("map_id", map.id);
    expect(left).toEqual([]);
    as(ava);
    expect((await actions.deleteMap(map.id)).ok).toBe(true);
    const { count } = await anonClient()
      .from("public_places")
      .select("*", { count: "exact", head: true })
      .in("id", [cafe, bar]);
    expect(count).toBe(2);
    const { count: items } = await ava.client
      .from("items")
      .select("*", { count: "exact", head: true });
    expect(items).toBe(1);
    expect(await publishing.getSharedLocation(cafe)).toEqual(SHARED);
  });
});

describe("a public map", () => {
  it("pins approved locations only, and says who recommended each place", async () => {
    const map = await makeMap(ben, { places: [bar, cafe, beach] });
    as(null);
    const open = (await data.getPublicMap(map.slug))!;
    expect(open).toMatchObject({ count: 3, pinned: 1, author: { username: ben.username } });
    expect(open.locations).toEqual({ [cafe]: SHARED });
    expect(open.entries.map((e) => e.recommendation.author.username)).toEqual([
      ben.username,
      ava.username,
      ava.username,
    ]);

    // Nothing private, in any public answer.
    const dump = (await publicDump()) + JSON.stringify(open);
    for (const secret of [
      NOTE,
      ADDRESS,
      `Private café ${WORD}`,
      String(PRIVATE.lat),
      ava.id,
      ben.id,
      ava.email,
      ben.email,
    ]) {
      expect(dump).not.toContain(secret);
    }

    // The owner withdraws her location: gone from Ben's map at once, the
    // place stays listed, and Ben has no way to put it back.
    as(ava);
    expect((await sharing.stopSharingLocation(cafe)).ok).toBe(true);
    as(null);
    const { data: raw } = await anonClient()
      .from("public_map_entries")
      .select("latitude, longitude")
      .eq("map_id", map.id);
    expect(raw).toEqual(Array(3).fill({ latitude: null, longitude: null }));
    expect(await publicDump()).not.toContain(String(SHARED.lat));
    as(ben);
    expect((await data.getOwnMap(map.id))?.locations).toEqual({});
    expect((await sharing.shareLocation(cafe, SHARED)).ok).toBe(false);

    // She unpublishes the place: gone altogether; Ben sees a gap, not what it was.
    await setStatus(ava, cafe, "unpublished");
    const seen = await data.getOwnMap(map.id);
    expect(seen).toMatchObject({ count: 2, unavailable: 1 });
    expect(JSON.stringify(seen)).not.toContain("Aurora");
    await setStatus(ava, cafe, "published");
    await actions.deleteMap(map.id);
  });

  it("serves an uploaded cover only while published", async () => {
    const map = await makeMap(ava, { places: [beach] });
    const target = await actions.newMapCoverPath(map.id, "png");
    if (!target.ok) throw new Error(target.error);
    const upload = await ava.client.storage
      .from("map-covers")
      .upload(target.path, makePng(), { contentType: "image/png" });
    expect(upload.error).toBeNull();
    const covered = await actions.setMapCover(map.id, { kind: "upload", path: target.path });
    if (!covered.ok) throw new Error(covered.error);
    expect(covered.map.cover?.src).toContain(`/api/map-covers/${map.id}`);
    const file = () => anonClient().rpc("map_cover_file", { p_map_id: map.id });
    expect((await file()).data).toHaveLength(1);
    // The storage path isn't in any public view.
    expect(await publicDump()).not.toContain(target.path);

    const theirs = await ben.client.storage
      .from("map-covers")
      .upload(`${ava.id}/${map.id}/${randomUUID()}.png`, makePng(), { contentType: "image/png" });
    expect(theirs.error).not.toBeNull();

    await actions.setMapStatus(map.id, "unpublished");
    expect((await file()).data).toEqual([]);
    const direct = await anonClient().storage.from("map-covers").download(target.path);
    expect(direct.error).not.toBeNull();
    // Deleting the map removes the file too.
    await actions.deleteMap(map.id);
    const { data: files } = await ava.client.storage.from("map-covers").list(`${ava.id}/${map.id}`);
    expect(files).toEqual([]);
  });
});

describe("finding maps", () => {
  const region = `Region ${WORD}`;
  const key = `region-${WORD}`;
  const other = `Island ${WORD}`;
  let food: string;
  let sand: string;
  let nature: string;
  let draft: string;

  beforeAll(async () => {
    food = (await makeMap(ava, { places: [bar], destination: `${other}, ${region}` })).id;
    sand = (await makeMap(ben, { places: [beach], category: "beaches", destination: region })).id;
    nature = (await makeMap(ava, { places: [beach], category: "nature", destination: region })).id;
    draft = (await makeMap(ben, { places: [bar], destination: region, live: false })).id;
  });

  const found = async (...args: Parameters<typeof data.listMaps>) =>
    (await data.listMaps(...args)).maps.map((map) => map.id);

  it("lists published maps, newest first, by category and destination", async () => {
    as(null);
    expect(await found("recent", { destination: key })).toEqual([nature, sand, food]);
    expect(await found("recent", { destination: `island-${WORD}` })).toEqual([food]);
    expect(await found("recent", { destination: key, category: "beaches" })).toEqual([sand]);
    expect(await found("recent", { destination: key, category: "food" })).not.toContain(draft);
    const facets = await data.getMapFacets({ destination: key });
    expect(Object.fromEntries(facets.categories.map((c) => [c.key, c.total]))).toEqual({
      food: 1,
      beaches: 1,
      nature: 1,
    });
    expect(
      (await data.getMapFacets()).destinations.find((place) => place.key === key),
    ).toMatchObject({ label: region, total: 3 });
  });

  it("pages without repeats", async () => {
    as(null);
    const first = await data.listMaps("recent", { destination: key }, { limit: 2 });
    expect(first.hasMore).toBe(true);
    const next = await data.listMaps(
      "recent",
      { destination: key },
      { limit: 2, offset: first.nextOffset, asOf: first.asOf },
    );
    expect([...first.maps, ...next.maps].map((map) => map.id)).toEqual([nature, sand, food]);
    expect(next.hasMore).toBe(false);
    // The action checks what it's sent.
    const filters = { category: null, destination: key, following: false };
    const page = { sort: "recent" as const, filters, offset: 0, asOf: first.asOf };
    expect((await actions.loadMaps(page)).ok).toBe(true);
    expect((await actions.loadMaps({ ...page, offset: -1 })).ok).toBe(false);
    expect((await actions.loadMaps({ ...page, sort: "rigged" as never })).ok).toBe(false);
  });

  it("ranks popular by saves from other people", async () => {
    as(ava);
    await actions.setMapSaved(nature, true); // her own: doesn't count
    as(cleo);
    await actions.setMapSaved(food, true);
    as(null);
    expect((await found("popular", { destination: key }))[0]).toBe(food);
    const { maps } = await data.listMaps("popular", { destination: key });
    expect(maps.map((map) => map.saves)).toEqual([1, 0, 0]);
  });

  it("shows maps by people someone follows", async () => {
    const { error } = await cleo.client.from("follows").insert({ followed_id: ben.id });
    if (error) throw error;
    as(cleo);
    expect(await found("recent", { following: true })).toEqual([sand]);
    as(null);
    expect(await found("recent", { following: true })).toEqual([]);
  });

  it("features only well-furnished maps", async () => {
    as(null);
    expect(await found("featured", { destination: key })).toEqual([]);
    // Three pins aren't enough without a picture.
    const map = await makeMap(ava, { places: [cafe, beach, bar], destination: region });
    for (const [user, place] of [
      [ava, cafe],
      [ava, beach],
      [ben, bar],
    ] as const) {
      as(user);
      expect((await sharing.shareLocation(place, SHARED)).ok).toBe(true);
    }
    expect(await found("featured", { destination: key })).toEqual([]);
    as(ava);
    const target = await actions.newMapCoverPath(map.id, "png");
    if (!target.ok) throw new Error(target.error);
    await ava.client.storage
      .from("map-covers")
      .upload(target.path, makePng(), { contentType: "image/png" });
    expect((await actions.setMapCover(map.id, { kind: "upload", path: target.path })).ok).toBe(
      true,
    );
    as(null);
    expect(await found("featured", { destination: key })).toEqual([map.id]);
    // Withdrawing one location is enough to drop it.
    as(ben);
    await sharing.stopSharingLocation(bar);
    as(null);
    expect(await found("featured", { destination: key })).toEqual([]);
    as(ava);
    await actions.deleteMap(map.id);
    await sharing.stopSharingLocation(cafe);
    await sharing.stopSharingLocation(beach);
  });

  it("puts published maps on their author's profile", async () => {
    as(null);
    const { maps } = await data.listProfileMaps(ben.username);
    expect(maps.map((map) => map.id)).toContain(sand);
    expect(maps.map((map) => map.id)).not.toContain(draft);
    expect(await data.countProfileMaps(ben.username)).toBe(maps.length);
  });

  it("finds published places to add, by name or person", async () => {
    as(ava);
    const all = await data.searchPlaces({ query: WORD, mine: false, offset: 0 });
    expect(all.recommendations.map((p) => p.id).sort()).toEqual([cafe, beach, bar].sort());
    const mine = await data.searchPlaces({ query: WORD, mine: true, offset: 0 });
    expect(mine.recommendations.map((p) => p.id).sort()).toEqual([cafe, beach].sort());
    // Her own list names her private saves, without their coordinates.
    const sources = await data.listPlaceSources();
    expect(sources.saves).toHaveLength(1);
    expect(sources.saves[0].recommendation?.id).toBe(cafe);
    expect(JSON.stringify(sources)).not.toContain(String(PRIVATE.lat));
    as(null);
    await expect(actions.findPlaces({ query: "", mine: false, offset: 0 })).rejects.toThrow();
    expect((await anonClient().rpc("search_places")).error?.code).toBe("42501");
  });
});

describe("saving maps", () => {
  it("keeps one private reference, and copes when the map goes away", async () => {
    const map = await makeMap(ben, { places: [bar] });
    const draft = await makeMap(ben, { places: [bar], live: false });
    as(cleo);
    const before = (await data.listSavedMaps()).saved.length;
    expect(await actions.setMapSaved(map.id, true)).toMatchObject({ ok: true, saved: true });
    expect(await actions.setMapSaved(map.id, true)).toMatchObject({ ok: true, saved: true });
    const { count } = await cleo.client
      .from("saved_maps")
      .select("*", { count: "exact", head: true })
      .eq("map_id", map.id);
    expect(count).toBe(1);
    expect(await data.isMapSaved(map.id)).toBe(true);
    expect((await actions.setMapSaved(draft.id, true)).ok).toBe(false);
    expect((await actions.setMapSaved(randomUUID(), true)).ok).toBe(false);

    // Nobody else can see who saved it, not even its author.
    for (const client of [ben.client, anonClient()]) {
      const { data: rows } = await client.from("saved_maps").select("*").eq("map_id", map.id);
      expect(rows ?? []).toEqual([]);
    }
    const forged = await ben.client.from("saved_maps").insert({ user_id: cleo.id, map_id: map.id });
    expect(forged.error?.code).toBe("42501");

    const latest = async () => {
      as(cleo);
      return (await data.listSavedMaps()).saved.find((entry) => entry.id === map.id);
    };
    expect((await latest())?.map?.title).toBe(map.title);
    as(ben);
    await actions.setMapStatus(map.id, "unpublished");
    expect(await latest()).toEqual({ id: map.id, map: null });
    // An unavailable one can still be removed, and comes back if republished.
    as(ben);
    await actions.setMapStatus(map.id, "published");
    expect((await latest())?.map?.id).toBe(map.id);
    as(ben);
    await actions.deleteMap(map.id);
    expect(await latest()).toBeUndefined();
    expect((await data.listSavedMaps()).saved).toHaveLength(before);
    as(null);
    expect(await actions.setMapSaved(draft.id, true)).toMatchObject({ ok: false, signIn: true });
  });
});

describe("what was there before", () => {
  it("still refuses coordinates in a recommendation", async () => {
    const { error } = await ava.client
      .from("publications")
      .update({ details: { latitude: "12.3", longitude: "4.5" } })
      .eq("id", cafe);
    expect(error?.code).toBe("23514");
  });

  it("drops a shared location with its recommendation", async () => {
    const place = await publish(ava, { title: `Brief ${WORD}` });
    as(ava);
    await sharing.shareLocation(place, SHARED);
    await ava.client.from("publications").delete().eq("id", place);
    const { count } = await adminClient()
      .from("publication_locations")
      .select("*", { count: "exact", head: true })
      .eq("publication_id", place);
    expect(count).toBe(0);
  });
});
