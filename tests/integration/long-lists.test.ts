import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { adminClient, deleteUser, onboardedUser } from "./helpers";

/**
 * Someone with a great many saves. The database gives at most 1,000 rows for
 * one question, and an address that names more than a couple of hundred saves
 * is too long, so what the pages show has to be asked for in parts.
 */

type User = Awaited<ReturnType<typeof onboardedUser>>;

const session = vi.hoisted(() => ({
  user: null as { id: string; username: string; client: unknown } | null,
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "http://localhost:3001" },
  getSupabaseConfig: () => ({ url: process.env.TEST_SUPABASE_URL!, publishableKey: "unused" }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.user?.client }));
vi.mock("@/features/profile/data", () => ({
  getSessionUser: async () => session.user,
  getViewer: async () => session.user,
}));

const { listCollections, listItems } = await import("@/features/library/data");
const { defaultListParams, PAGE_SIZE } = await import("@/features/library/query");
const { getLibrarySection } = await import("@/features/library/sections");

const SAVES = 1100;
const GENRES = 30;
const EACH = 8;
let nora: User;

const genre = (n: number) => `Genre ${String(n % GENRES).padStart(2, "0")}`;
const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1) + minutes * 60_000).toISOString();

beforeAll(async () => {
  nora = await onboardedUser("long-nora", "Nora Long");
  session.user = { id: nora.id, username: nora.username, client: nora.client };
  // Only the database says when something was saved, or whoever looks after it.
  await adminClient()
    .from("items")
    .insert(
      Array.from({ length: SAVES }, (_, n) => ({
        user_id: nora.id,
        type: "movie",
        title: `Film ${n}`,
        created_at: at(n),
        thumbnail_url: "https://images.example/film.jpg",
        metadata: n < GENRES * EACH ? { details: { genre: genre(n) } } : {},
      })),
    )
    .throwOnError();
  await nora.client
    .from("collections")
    .insert(
      Array.from({ length: GENRES }, (_, n) => ({
        name: `Only ${genre(n)}`,
        kind: "smart",
        rules: { genre: genre(n) },
      })),
    )
    .throwOnError();
});

afterAll(async () => {
  if (nora) await deleteUser(nora.id);
});

describe("a library with more than a thousand saves", () => {
  const scope = getLibrarySection("movies").scope!;
  const upTo = (page: number) => listItems(scope, { ...defaultListParams, page });

  it("shows as much of it as was asked for, in order and none twice", async () => {
    for (const page of [1, 3, 7]) {
      const list = await upTo(page);
      expect(list).toMatchObject({ total: SAVES, hasMore: true });
      expect(list.items.map(({ title }) => title)).toEqual(
        Array.from({ length: PAGE_SIZE * page }, (_, n) => `Film ${SAVES - 1 - n}`),
      );
    }
  });

  it("shows it to its end", async () => {
    const { items, total, hasMore } = await upTo(Math.ceil(SAVES / PAGE_SIZE));
    expect({ total, hasMore, shown: items.length }).toEqual({
      total: SAVES,
      hasMore: false,
      shown: SAVES,
    });
    expect(new Set(items.map(({ id }) => id)).size).toBe(SAVES);
    expect(items.at(-1)?.title).toBe("Film 0");
  });

  it("shows pictures from every smart collection, however many there are", async () => {
    const collections = await listCollections();
    expect(collections).toHaveLength(GENRES);
    for (const { name, itemCount, images } of collections) {
      expect({ name, itemCount, images: images.length }).toEqual({
        name,
        itemCount: EACH,
        images: 3,
      });
    }
  });
});
