import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AiLimitError, UnwatchableError } from "@/features/enrichment/ai/provider";
import { extractLink, type LinkExtraction } from "@/features/enrichment/extract-link";
import { readNotes } from "@/features/enrichment/notes";
import { processItem } from "@/features/enrichment/pipeline";
import { readLink } from "@/features/enrichment/read-link";
import { takeWaiting } from "@/features/enrichment/schedule";
import { deleteUser, fakeAi, signedInUser } from "./helpers";

/**
 * What becomes of a save while its notes are being made, and when the AI
 * service can't make them, or not now: against the real local database, with a
 * page and a service made up here.
 */

vi.mock("@/features/enrichment/read-link", () => ({ readLink: vi.fn() }));
vi.mock("@/features/enrichment/extract-link", async (original) => ({
  ...(await original<typeof import("@/features/enrichment/extract-link")>()),
  extractLink: vi.fn(),
}));

type User = Awaited<ReturnType<typeof signedInUser>>;
type Db = Parameters<typeof processItem>[0];
const db = (user: User) => user.client as unknown as Db;

let ana: User;
let ben: User;
beforeAll(async () => {
  ana = await signedInUser("waiting-ana");
  ben = await signedInUser("waiting-ben");
});
afterAll(async () => {
  await Promise.all([ana && deleteUser(ana.id), ben && deleteUser(ben.id)]);
});

const about = "How wild yeast makes bread rise, what gluten does, and why the dough has to rest.";
const page: LinkExtraction = {
  title: "How bread rises",
  description: about,
  siteName: "YouTube",
  author: "Bread School",
  publishedAt: null,
  faviconUrl: null,
  imageUrl: null,
  embedProvider: "YouTube",
  structured: null,
  text: `${about} More in the description.`,
  textKind: "description",
  page: { parts: [], features: [] },
  topics: [],
  minutes: null,
  seconds: 600,
  repository: null,
  paper: null,
  pdf: null,
  typeHint: "video",
  startSeconds: null,
  transcript: null,
  found: true,
  retryable: false,
  notes: [],
  aiOptOut: [],
  unlisted: false,
};

/** A saved video, as the background work finds it. */
async function save(user: User, id: string, says: Partial<LinkExtraction> = {}) {
  const url = `https://www.youtube.com/watch?v=${id}`;
  vi.mocked(readLink).mockResolvedValue({ ...page, ...says });
  const { data, error } = await user.client
    .from("items")
    .insert({ type: "video", title: url, original_url: url, canonical_url: url })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function read(user: User, id: string) {
  const { data, error } = await user.client
    .from("items")
    .select("type, title, metadata, enrichment_status, enrichment_error, enrichment_fingerprint")
    .eq("id", id)
    .single();
  if (error) throw error;
  const { data: notes } = await user.client
    .from("item_notes")
    .select("page, ai")
    .eq("item_id", id)
    .maybeSingle();
  const { metadata, ...item } = data;
  const { enrichment, insights } = metadata as Record<string, Record<string, unknown>>;
  return { ...item, enrichment, insights, notes: readNotes(notes) };
}

const gemini = { id: "gemini", vendor: "google", seesOwn: false, watches: true } as const;
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000);
const full = (until: Date) => fakeAi(new AiLimitError("No more for today.", until), gemini);

describe("while the notes are being made", () => {
  it("shows what the page says already, and leaves what the person changes", async () => {
    const parts = [{ title: "Wild yeast", at: 0 }];
    const id = await save(ana, "iiiiiiiiiii", { page: { parts, features: [] } });
    let meanwhile: Awaited<ReturnType<typeof read>> | undefined;
    const provider = fakeAi(async () => {
      meanwhile = await read(ana, id);
      await ana.client.from("items").update({ title: "Watch with Mum" }).eq("id", id);
      return { type: "video", overview: "Yeast.", details: { creator: "Someone else" } };
    }, gemini);
    await processItem(db(ana), ana.id, id, { provider });
    expect(meanwhile).toMatchObject({
      title: "How bread rises",
      enrichment_status: "processing",
      enrichment: { ai: "making", text_kind: "description" },
      insights: undefined,
      notes: { page: { parts }, ai: null },
    });
    expect(await read(ana, id)).toMatchObject({
      title: "Watch with Mum",
      enrichment_status: "ready",
      enrichment: { ai: "done", text_kind: "description" },
      insights: { summary: "Yeast." },
      notes: { page: { parts }, ai: { basis: "video" } },
    });
  });

  it("doesn't take its own first guess for the person's choice", async () => {
    // The page looks like a product's; whoever reads it knows better.
    const id = await save(ana, "jjjjjjjjjjj", {
      typeHint: "product",
      embedProvider: null,
      seconds: null,
    });
    let first: string | undefined;
    const provider = fakeAi(async () => {
      first = (await read(ana, id)).type;
      return { type: "article", overview: "Yeast." };
    }, gemini);
    await processItem(db(ana), ana.id, id, { provider });
    expect(first).toBe("product");
    expect((await read(ana, id)).type).toBe("article");
  });

  it("asks nobody about something that's been deleted meanwhile", async () => {
    const id = await save(ana, "kkkkkkkkkkk");
    vi.mocked(readLink).mockImplementation(async () => {
      await ana.client.from("items").update({ deleted_at: new Date().toISOString() }).eq("id", id);
      await ana.client.from("items").delete().eq("id", id);
      return page;
    });
    const provider = fakeAi({ overview: "Too late." }, gemini);
    expect(await processItem(db(ana), ana.id, id, { provider })).toBeNull();
    expect(provider.calls).toHaveLength(0);
  });
});

describe("an overloaded service", () => {
  it("is asked again a little later, like one that takes no more today", async () => {
    const overrun = (until: Date) => fakeAi(new AiLimitError("Overloaded.", until, true), gemini);
    const id = await save(ben, "lllllllllll");
    const until = inHours(0.1);
    const outcome = await processItem(db(ben), ben.id, id, { provider: overrun(until) });
    expect(outcome).toEqual({ status: "ready", message: null });
    expect(await read(ben, id)).toMatchObject({
      title: "How bread rises",
      enrichment_fingerprint: null,
      enrichment: { ai: "busy", ai_from: until.toISOString() },
    });
    expect(await takeWaiting(db(ben), ben.id)).toEqual([]);
    const past = await save(ben, "mmmmmmmmmmm");
    await processItem(db(ben), ben.id, past, { provider: overrun(inHours(-0.1)) });
    expect(await takeWaiting(db(ben), ben.id)).toEqual([past]);
  });
});

describe("a service that takes no more today", () => {
  it("leaves the save complete but for its notes, and those are made later", async () => {
    const until = inHours(5);
    const id = await save(ana, "aaaaaaaaaaa");
    const outcome = await processItem(db(ana), ana.id, id, { provider: full(until) });
    expect(outcome).toEqual({ status: "ready", message: null });
    const waiting = await read(ana, id);
    expect(waiting).toMatchObject({
      title: "How bread rises",
      enrichment_status: "ready",
      enrichment_error: null,
      // It isn't done, so the same link saved again doesn't copy it.
      enrichment_fingerprint: null,
      enrichment: { ai: "waiting", ai_from: until.toISOString() },
    });
    expect(waiting.notes.ai).toBeNull();

    // Not before there's room again.
    expect(await takeWaiting(db(ana), ana.id)).toEqual([]);
    expect((await read(ana, id)).enrichment_status).toBe("ready");
  });

  it("is asked again once its time has come, about nobody else's saves", async () => {
    const past = inHours(-1);
    const mine = await save(ana, "bbbbbbbbbbb");
    await processItem(db(ana), ana.id, mine, { provider: full(past) });
    const bens = await save(ben, "ccccccccccc");
    await processItem(db(ben), ben.id, bens, { provider: full(past) });
    const gone = await save(ana, "ddddddddddd");
    await processItem(db(ana), ana.id, gone, { provider: full(past) });
    await ana.client.from("items").update({ deleted_at: new Date().toISOString() }).eq("id", gone);

    // Not even when asked for by somebody else.
    expect(await takeWaiting(db(ana), ben.id)).toEqual([]);
    expect(await takeWaiting(db(ana), ana.id)).toEqual([mine]);
    // Whoever comes second finds it taken.
    expect(await takeWaiting(db(ana), ana.id)).toEqual([]);
    expect((await read(ana, mine)).enrichment_status).toBe("pending");
    expect((await read(ben, bens)).enrichment_status).toBe("ready");

    const provider = fakeAi({ type: "video", overview: "Yeast.", model: "the-next-one" }, gemini);
    await processItem(db(ana), ana.id, mine, { provider });
    const made = await read(ana, mine);
    expect(made).toMatchObject({
      enrichment_status: "ready",
      enrichment: { ai: "done" },
      insights: { summary: "Yeast.", provider: "gemini", model: "the-next-one" },
    });
    expect(made.enrichment.ai_from).toBeUndefined();
    expect(made.enrichment_fingerprint).not.toBeNull();
    expect(made.notes.ai?.basis).toBe("video");
  });
});

describe("a video that can't be watched", () => {
  const unwatchable = new UnwatchableError("It has to be public.");

  it("gets notes from what its maker wrote, and they say so", async () => {
    const provider = fakeAi(async () => {
      if (provider.calls.length === 1) throw unwatchable;
      return { type: "video", overview: "Covers how bread rises." };
    }, gemini);
    const id = await save(ana, "eeeeeeeeeee");
    await processItem(db(ana), ana.id, id, { provider });
    expect(provider.calls).toHaveLength(2);
    expect(provider.calls[1]).toMatchObject({ basis: "description", video: null, text: page.text });
    const { notes, enrichment } = await read(ana, id);
    expect(enrichment.ai).toBe("done");
    expect(notes.ai?.basis).toBe("description");
  });

  it("says why there are none when nothing is written about it", async () => {
    const provider = fakeAi(unwatchable, gemini);
    const id = await save(ana, "fffffffffff", { description: null, text: null, textKind: null });
    await processItem(db(ana), ana.id, id, { provider });
    expect(provider.calls).toHaveLength(1);
    expect(await read(ana, id)).toMatchObject({
      enrichment_error: "It has to be public.",
      enrichment: { ai: "failed" },
    });
  });
});

describe("a video whose page can't be read", () => {
  const unread = { unlisted: null, description: null, text: null, textKind: null };

  it("isn't given to a service that may keep it until it's known to be public", async () => {
    vi.mocked(extractLink)
      .mockReset()
      .mockResolvedValue({ ...page, ...unread });
    const provider = fakeAi({ type: "video", overview: "Yeast." }, gemini);
    const id = await save(ana, "nnnnnnnnnnn", unread);
    const outcome = await processItem(db(ana), ana.id, id, { provider });
    // It was asked for once more before giving up.
    expect(extractLink).toHaveBeenCalledTimes(1);
    expect(provider.calls).toHaveLength(0);
    expect(outcome).toEqual({
      status: "partial",
      message: "YouTube's page about it couldn't be read just now.",
    });
    expect((await read(ana, id)).enrichment.ai).toBe("failed");

    vi.mocked(extractLink).mockResolvedValue(page);
    const again = await save(ana, "ooooooooooo", unread);
    await processItem(db(ana), ana.id, again, { provider });
    expect(provider.calls).toHaveLength(1);
    expect(await read(ana, again)).toMatchObject({
      enrichment: { ai: "done" },
      notes: { ai: { basis: "video" } },
    });
  });

  it("is no problem where there's no service", async () => {
    vi.mocked(extractLink).mockResolvedValue({ ...page, ...unread });
    const id = await save(ana, "ppppppppppp", unread);
    expect(await processItem(db(ana), ana.id, id, { provider: null })).toEqual({
      status: "ready",
      message: null,
    });
    expect((await read(ana, id)).enrichment.ai).toBe("not_configured");
  });
});

describe("something shared by its link", () => {
  it("isn't given to a service that may keep it", async () => {
    const provider = fakeAi({ overview: "Not for me." }, gemini);
    const id = await save(ana, "ggggggggggg", { unlisted: true });
    const outcome = await processItem(db(ana), ana.id, id, { provider });
    expect(provider.calls).toHaveLength(0);
    expect(outcome?.status).toBe("ready");
    expect((await read(ana, id)).enrichment.ai).toBe("kept_private");

    // One that keeps nothing may read what its page says, but not watch it.
    const careful = fakeAi({ type: "video", overview: "Bread." }, { ...gemini, seesOwn: true });
    const other = await save(ana, "hhhhhhhhhhh", { unlisted: true });
    await processItem(db(ana), ana.id, other, { provider: careful });
    expect(careful.calls).toHaveLength(1);
    expect(careful.calls[0]).toMatchObject({ basis: "description", video: null });
  });
});
