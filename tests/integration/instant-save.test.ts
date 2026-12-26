import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { anonClient, deleteUser, signedInUser } from "./helpers";

/**
 * What the browser extension asks for (`/api/library/capture`), against the
 * local database as real users. Only the request context is stubbed, so pages
 * aren't read afterwards and no request leaves the machine.
 */

type User = Awaited<ReturnType<typeof signedInUser>>;
const session = vi.hoisted(() => ({ user: null as { id: string; client: unknown } | null }));
const later = vi.hoisted(() => ({ jobs: 0 }));

vi.mock("next/cache", () => ({
  revalidateTag: () => {},
  updateTag: () => {
    throw new Error("updateTag can only be called from within a Server Action");
  },
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: () => void later.jobs++,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => session.user?.client ?? anonClient(),
}));
vi.mock("@/features/profile/data", () => ({ getSessionUser: async () => session.user }));

const { POST } = await import("@/app/api/library/capture/route");

let ana: User;
let bo: User;

beforeAll(async () => {
  [ana, bo] = await Promise.all([signedInUser("instant-ana"), signedInUser("instant-bo")]);
});
afterAll(async () => {
  await Promise.all([ana && deleteUser(ana.id), bo && deleteUser(bo.id)]);
});

const EXTENSION = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";

async function capture(user: User | null, body: unknown, origin: string | null = EXTENSION) {
  session.user = user;
  const response = await POST(
    new NextRequest("http://localhost:3001/api/library/capture", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  return { status: response.status, ...(await response.json()) };
}

const idOf = (href: string) => href.split("/").at(-1)!;

async function itemsOf(user: User) {
  const { data, error } = await user.client.from("items").select("*").order("created_at");
  if (error) throw error;
  return data;
}

describe("links", () => {
  it("saves a page with its tab's title, privately, to be read afterwards", async () => {
    const jobs = later.jobs;
    const { status, saved } = await capture(ana, {
      url: "https://example.com/tea?utm_source=x#top",
      title: " All about\n tea ",
    });
    expect(status).toBe(200);
    expect(saved).toMatchObject({ existing: false, archived: false });
    const [item] = await itemsOf(ana);
    expect(saved.href).toBe(`/saved/${item.id}`);
    expect(item).toMatchObject({
      user_id: ana.id,
      type: "article",
      origin: "link",
      title: "All about tea",
      original_url: "https://example.com/tea?utm_source=x#top",
      canonical_url: "https://example.com/tea",
      locked_fields: [],
    });
    expect(later.jobs).toBe(jobs + 1);
    expect((await bo.client.from("items").select("id").eq("id", item.id)).data).toEqual([]);
  });

  it("finds the one that's there, whatever its address looks like", async () => {
    const before = (await itemsOf(ana)).length;
    const again = await capture(ana, { url: "https://example.com/tea/?fbclid=1", title: "Tea" });
    expect(again.saved.existing).toBe(true);
    expect((await itemsOf(ana)).length).toBe(before);

    await ana.client
      .from("items")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", idOf(again.saved.href));
    const archived = await capture(ana, { url: "https://example.com/tea" });
    expect(archived.saved).toMatchObject({ existing: true, archived: true });
    // Someone else's save has nothing to do with it.
    expect((await capture(bo, { url: "https://example.com/tea" })).saved.existing).toBe(false);
  });

  it("saves again what's in the trash", async () => {
    const first = await capture(ana, { url: "https://example.com/trash" });
    await ana.client
      .from("items")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", idOf(first.saved.href));
    const second = await capture(ana, { url: "https://example.com/trash" });
    expect(second.saved.existing).toBe(false);
    expect(second.saved.href).not.toBe(first.saved.href);
  });

  it("saves once when it's asked several times at the same moment", async () => {
    // Pressed again because the first one took long: both reach Mimi together.
    for (const what of [{ url: "https://example.com/impatient" }, { text: "Impatient words" }]) {
      const before = (await itemsOf(ana)).length;
      const answers = await Promise.all([1, 2, 3].map(() => capture(ana, what)));
      expect((await itemsOf(ana)).length).toBe(before + 1);
      expect(new Set(answers.map(({ saved }) => saved.href)).size).toBe(1);
      expect(answers.filter(({ saved }) => !saved.existing)).toHaveLength(1);
    }
  });

  it.each([
    [{ url: "https://youtu.be/dQw4w9WgXcQ" }, { type: "video", title: "YouTube video" }],
    [
      { url: "https://example.com/how-to-brew", title: "example.com/how-to-brew" },
      { type: "article", title: "How to brew" },
    ],
    [{ url: "https://example.com/long", title: "a".repeat(900) }, { title: "a".repeat(300) }],
    // Cut in the middle of an emoji, here or by the page itself.
    [{ url: "https://example.com/cut", title: `${"a".repeat(299)}🍵` }, { title: "a".repeat(299) }],
    [{ url: "https://example.com/half", title: "Tea \ud83c" }, { title: "Tea" }],
  ])("gives %j a type and a title", async (what, expected) => {
    const { saved } = await capture(ana, what);
    const item = (await itemsOf(ana)).find(({ id }) => id === idOf(saved.href));
    expect(item).toMatchObject(expected);
  });
});

describe("words", () => {
  const text = "Steep for 3 minutes.\nMore at https://example.com/steep";

  it("saves them as a note, also with an address in them", async () => {
    const jobs = later.jobs;
    const { saved } = await capture(ana, { text: `  ${text}  ` });
    const note = (await itemsOf(ana)).find(({ id }) => id === idOf(saved.href));
    expect(note).toMatchObject({
      type: "note",
      origin: "written",
      title: "Steep for 3 minutes.",
      description: text,
      original_url: null,
    });
    // Notes are never read by anything.
    expect(later.jobs).toBe(jobs);
  });

  it("doesn't save the same words twice, but does save others that begin alike", async () => {
    expect((await capture(ana, { text })).saved.existing).toBe(true);
    expect((await capture(ana, { text: `${text}!` })).saved.existing).toBe(false);
    expect((await capture(bo, { text })).saved.existing).toBe(false);
  });

  it("leaves out half an emoji", async () => {
    const { saved } = await capture(ana, { text: "Half \ud83c here 🍵" });
    const note = (await itemsOf(ana)).find(({ id }) => id === idOf(saved.href));
    expect(note?.description).toBe("Half  here 🍵");
  });

  it("takes as much as a note can hold", async () => {
    const long = "é ".repeat(10_000).trim();
    expect((await capture(ana, { text: long })).saved.existing).toBe(false);
    expect((await capture(ana, { text: long })).saved.existing).toBe(true);
    expect(await capture(ana, { text: "a".repeat(20_001) })).toMatchObject({ status: 400 });
  });
});

describe("what's refused", () => {
  it("only listens to an extension", async () => {
    const before = (await itemsOf(ana)).length;
    const what = { url: "https://example.com/sneaky" };
    for (const origin of [null, "null", "https://evil.example", "http://localhost:3001"]) {
      expect(await capture(ana, what, origin)).toMatchObject({ status: 403 });
    }
    expect((await itemsOf(ana)).length).toBe(before);
  });

  it("saves what waited in the browser only for who it belongs to", async () => {
    const what = { url: "https://example.com/waited" };
    const [hers, his] = [(await itemsOf(ana)).length, (await itemsOf(bo)).length];
    const answer = await capture(bo, { ...what, for: ana.id });
    expect(answer).toEqual({ status: 409, error: "Someone else is signed in.", account: bo.id });
    expect((await itemsOf(bo)).length).toBe(his);

    const { saved, account } = await capture(ana, { ...what, for: ana.id });
    expect([saved.existing, account]).toEqual([false, ana.id]);
    expect((await itemsOf(ana)).length).toBe(hers + 1);
  });

  it("says who's signed in when it's asked for nothing, and saves nothing", async () => {
    const before = (await itemsOf(ana)).length;
    expect(await capture(ana, {})).toMatchObject({ status: 400, account: ana.id });
    expect((await itemsOf(ana)).length).toBe(before);
  });

  it("tells someone who's signed out", async () => {
    const answer = await capture(null, { url: "https://example.com/" });
    expect(answer).toEqual({ status: 401, error: "Sign in first." });
  });

  it.each([
    [{ url: "chrome://extensions/" }, /http/],
    [{ url: "javascript:alert(1)" }, /http/],
    [{ url: "http://localhost:8080/" }, /website address/],
    [{ url: "https://name:secret@example.com/" }, /password/],
    [{ url: `https://example.com/${"a".repeat(2048)}` }, /too long/],
    [{ text: "  \n " }, /Write something/],
    [{}, /nothing to save/],
    ["not json", /nothing to save/],
    [[], /nothing to save/],
  ])("says why it can't save %j", async (body, why) => {
    const answer = await capture(ana, body);
    expect(answer.status).toBe(400);
    expect(answer.error).toMatch(why);
  });

  it("says little when the database fails", async () => {
    const broken = {
      from: () => {
        throw new Error("secret detail");
      },
    };
    const answer = await capture({ ...ana, client: broken as never }, { text: "Words" });
    expect(answer).toEqual({
      status: 500,
      error: "Something went wrong on our side. Please try again.",
    });
  });
});
