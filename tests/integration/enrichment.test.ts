import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AiError } from "@/features/enrichment/ai/provider";
import { readNotes, type AiNotes } from "@/features/enrichment/notes";
import { fingerprintFor, processItem } from "@/features/enrichment/pipeline";
import { deleteUser, fakeAi, makePng, signedInUser } from "./helpers";

/**
 * Stage 6: background processing against the real local database and storage,
 * running as the signed-in user (so Row Level Security applies).
 *
 * The AI provider here is a test double: no AI credentials are configured in
 * this environment, so these tests check what the pipeline does with a
 * model's answer (and with failures), not the model itself. Links used here
 * point at private addresses on purpose, so no request leaves the machine.
 */

type User = Awaited<ReturnType<typeof signedInUser>>;
type Db = Parameters<typeof processItem>[0];

let alice: User;
let bob: User;

const db = (user: User) => user.client as unknown as Db;

beforeAll(async () => {
  alice = await signedInUser("enrich-alice");
  bob = await signedInUser("enrich-bob");
});

afterAll(async () => {
  await Promise.all([alice && deleteUser(alice.id), bob && deleteUser(bob.id)]);
});

async function addItem(user: User, values: Record<string, unknown>) {
  const { data, error } = await user.client
    .from("items")
    .insert({ type: "website", title: "Untitled", ...values })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function getItem(user: User, id: string) {
  const { data, error } = await user.client
    .from("items")
    .select(
      "user_id, type, title, description, metadata, is_favorite, archived_at, deleted_at, enrichment_status, enrichment_error, enrichment_attempts, enrichment_fingerprint, locked_fields",
    )
    .eq("id", id)
    .single();
  if (error) throw error;
  return data as typeof data & { metadata: Record<string, Record<string, unknown>> };
}

/** Uploads a file the way the Save dialog does and creates its item. */
async function addUpload(
  user: User,
  file: { bytes: Buffer; mime: string; ext: string; kind: "image" | "document" },
  values: Record<string, unknown> = {},
) {
  const path = `${user.id}/${randomUUID()}/original.${file.ext}`;
  const { error: uploadError } = await user.client.storage
    .from("item-assets")
    .upload(path, new Blob([new Uint8Array(file.bytes)], { type: file.mime }));
  if (uploadError) throw uploadError;
  const id = await addItem(user, {
    type: file.kind === "image" ? "image" : "pdf",
    title: `upload.${file.ext}`,
    source: "Upload",
    ...values,
  });
  const { error } = await user.client.from("item_assets").insert({
    item_id: id,
    kind: file.kind,
    storage_path: path,
    mime_type: file.mime,
    byte_size: file.bytes.length,
    file_name: `upload.${file.ext}`,
  });
  if (error) throw error;
  return id;
}

const NOTES: AiNotes = {
  basis: "article",
  partial: false,
  sections: [],
  concepts: [],
  remember: [],
  offers: [],
  builtWith: [],
};

async function notesOf(user: User, id: string) {
  const { data, error } = await user.client
    .from("item_notes")
    .select("page, ai")
    .eq("item_id", id)
    .maybeSingle();
  if (error) throw error;
  return readNotes(data);
}

function makePdf(text: string) {
  const stream = deflateSync(Buffer.from(`BT /F1 12 Tf 72 720 Td (${text}) Tj ET`, "latin1"));
  return Buffer.concat([
    Buffer.from(
      "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n" +
        `4 0 obj << /Length ${stream.length} /Filter /FlateDecode >> stream\n`,
      "latin1",
    ),
    stream,
    Buffer.from(
      "\nendstream endobj\n5 0 obj << /Title (Quarterly Garden Plan) /Author (Alice) >> endobj\ntrailer << /Root 1 0 R /Info 5 0 R >>\n%%EOF",
      "latin1",
    ),
  ]);
}

describe("enrichment columns are protected", () => {
  it("starts links as pending and notes and quotes as skipped", async () => {
    const link = await addItem(alice, { original_url: "https://example.com/a" });
    const note = await addItem(alice, { type: "note", title: "n", description: "private words" });
    const quote = await addItem(alice, { type: "quote", title: "q", description: "words" });
    expect((await getItem(alice, link)).enrichment_status).toBe("pending");
    expect((await getItem(alice, note)).enrichment_status).toBe("skipped");
    expect((await getItem(alice, quote)).enrichment_status).toBe("skipped");
  });

  it("doesn't let a client set processing results when saving", async () => {
    const { error } = await alice.client
      .from("items")
      .insert({ type: "website", title: "x", enrichment_status: "ready" });
    expect(error?.code).toBe("42501");
  });

  it("rejects unknown statuses, lock names and attempt counts", async () => {
    const id = await addItem(alice, { original_url: "https://example.com/b" });
    for (const bad of [
      { enrichment_status: "done" },
      { locked_fields: ["user_id"] },
      { locked_fields: ["title", "is_favorite"] },
      { enrichment_attempts: 99 },
      { enrichment_attempts: -1 },
    ]) {
      const { error } = await alice.client.from("items").update(bad).eq("id", id);
      expect(error?.code, JSON.stringify(bad)).toBe("23514");
    }
  });

  it("keeps extracted text private to its owner", async () => {
    const id = await addItem(alice, { original_url: "https://example.com/c" });
    const saved = await alice.client
      .from("item_extracts")
      .insert({ item_id: id, kind: "article", content: "Alice's article text" });
    expect(saved.error).toBeNull();

    const peek = await bob.client.from("item_extracts").select("content").eq("item_id", id);
    expect(peek.data).toEqual([]);
    const write = await bob.client
      .from("item_extracts")
      .insert({ item_id: id, kind: "article", content: "Bob was here" });
    expect(write.error).not.toBeNull();
    const overwrite = await bob.client
      .from("item_extracts")
      .update({ content: "Bob was here" })
      .eq("item_id", id)
      .select("item_id");
    expect(overwrite.data ?? []).toEqual([]);
    const ownerChange = await alice.client
      .from("item_extracts")
      .update({ user_id: bob.id } as never)
      .eq("item_id", id);
    expect(ownerChange.error?.code).toBe("42501");
    const { data } = await alice.client.from("item_extracts").select("content").eq("item_id", id);
    expect(data).toEqual([{ content: "Alice's article text" }]);
  });
});

describe("processing (Stage 6)", () => {
  it("refuses links to private or local addresses (SSRF)", async () => {
    for (const url of [
      "http://127.0.0.1:54321/rest/v1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://localhost/admin",
    ]) {
      const id = await addItem(alice, { original_url: url, canonical_url: url });
      const outcome = await processItem(db(alice), alice.id, id, { provider: null });
      expect(outcome?.status, url).toBe("partial");
      const item = await getItem(alice, id);
      expect(item.enrichment_status).toBe("partial");
      expect(item.enrichment_error).toMatch(/private or local address/);
      // The link and title are kept as saved.
      expect(item.title).toBe("Untitled");
    }
  });

  it("reads a PDF's title and text without AI", async () => {
    const id = await addUpload(alice, {
      bytes: makePdf("Plant tomatoes in late spring after the last frost."),
      mime: "application/pdf",
      ext: "pdf",
      kind: "document",
    });
    const outcome = await processItem(db(alice), alice.id, id, { provider: null });
    expect(outcome?.status).toBe("ready");
    const item = await getItem(alice, id);
    expect(item.title).toBe("Quarterly Garden Plan");
    expect(item.type).toBe("pdf");
    expect(item.metadata.document).toMatchObject({ page_count: 1, author: "Alice" });
    expect(item.metadata.enrichment).toMatchObject({ text_kind: "pdf_text", ai: "not_configured" });
    const { data } = await alice.client
      .from("item_extracts")
      .select("kind, content")
      .eq("item_id", id)
      .single();
    expect(data).toEqual({
      kind: "pdf_text",
      content: "Plant tomatoes in late spring after the last frost.",
    });
  });

  it("never changes a title the user chose", async () => {
    const id = await addUpload(
      alice,
      {
        bytes: makePdf("Some text that is long enough."),
        mime: "application/pdf",
        ext: "pdf",
        kind: "document",
      },
      { title: "My plan", locked_fields: ["title"] },
    );
    await processItem(db(alice), alice.id, id, { provider: null });
    expect((await getItem(alice, id)).title).toBe("My plan");
  });

  it("says plainly that images need AI when none is configured", async () => {
    const id = await addUpload(alice, {
      bytes: makePng(),
      mime: "image/png",
      ext: "png",
      kind: "image",
    });
    const outcome = await processItem(db(alice), alice.id, id, { provider: null });
    expect(outcome?.status).toBe("skipped");
    const item = await getItem(alice, id);
    expect(item.enrichment_error).toMatch(/needs AI/);
    expect(item.metadata.insights ?? {}).toEqual({});
  });

  it("stores what the AI read from a screenshot, as suggestions", async () => {
    const provider = fakeAi({
      type: "recipe",
      confidence: 0.92,
      title: "Lemon tart",
      overview: "A recipe card for a lemon tart.",
      takeaways: ["Rest the dough overnight"],
      suggestedTags: ["baking", "dessert"],
      visibleText: "Lemon tart\n200 g flour\n3 lemons",
      details: { servings: "8", ingredients: ["200 g flour", "3 lemons"] },
    });
    const id = await addUpload(alice, {
      bytes: makePng(),
      mime: "image/png",
      ext: "png",
      kind: "image",
    });
    const outcome = await processItem(db(alice), alice.id, id, { provider });
    expect(outcome?.status).toBe("ready");

    // The image itself was sent; the personal note never is.
    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0].image?.mediaType).toBe("image/png");

    const item = await getItem(alice, id);
    expect(item.type).toBe("image"); // uploads keep their type until the user accepts
    expect(item.title).toBe("Lemon tart");
    expect(item.metadata.insights).toMatchObject({
      summary: "A recipe card for a lemon tart.",
      summary_source: "ai",
      suggested_type: "recipe",
      suggested_tags: ["baking", "dessert"],
      provider: "fake",
      model: "test-model",
    });
    expect(item.metadata.details).toEqual({
      servings: "8",
      ingredients: ["200 g flour", "3 lemons"],
    });
    const { data } = await alice.client
      .from("item_extracts")
      .select("kind")
      .eq("item_id", id)
      .single();
    expect(data?.kind).toBe("image_text");
    // Ownership and privacy fields are untouched.
    expect(item).toMatchObject({
      user_id: alice.id,
      is_favorite: false,
      archived_at: null,
      deleted_at: null,
    });
  });

  it("reports an AI failure, then recovers on retry", async () => {
    const id = await addUpload(alice, {
      bytes: makePng(),
      mime: "image/png",
      ext: "png",
      kind: "image",
    });
    const broken = fakeAi(new AiError("The AI service is busy. Try again in a moment.", true));
    const first = await processItem(db(alice), alice.id, id, { provider: broken });
    expect(first?.status).toBe("partial");
    let item = await getItem(alice, id);
    expect(item.enrichment_error).toMatch(/busy/);
    expect(item.enrichment_fingerprint).toBeNull();

    // The person writes their own summary in the meantime.
    await alice.client
      .from("items")
      .update({ metadata: { insights: { summary: "My words.", summary_source: "user" } } })
      .eq("id", id);

    // Retry (what the "Try again" button does).
    await alice.client.from("items").update({ enrichment_status: "pending" }).eq("id", id);
    const working = fakeAi({ type: "image", overview: "A sunny sky." });
    const second = await processItem(db(alice), alice.id, id, { provider: working, force: true });
    expect(second?.status).toBe("ready");
    item = await getItem(alice, id);
    expect(item.enrichment_error).toBeNull();
    expect(item.enrichment_attempts).toBe(2);
    // The AI ran, but the person's own summary is kept.
    expect(working.calls).toHaveLength(1);
    expect(item.metadata.insights).toMatchObject({ summary: "My words.", summary_source: "user" });
  });

  it("doesn't process the same item twice", async () => {
    const provider = fakeAi({ overview: "Once." });
    const id = await addUpload(alice, {
      bytes: makePng(),
      mime: "image/png",
      ext: "png",
      kind: "image",
    });
    const [a, b] = await Promise.all([
      processItem(db(alice), alice.id, id, { provider }),
      processItem(db(alice), alice.id, id, { provider }),
    ]);
    expect([a?.status, b?.status].filter(Boolean)).toEqual(["ready"]);
    // Finished items aren't picked up again.
    expect(await processItem(db(alice), alice.id, id, { provider })).toBeNull();
    expect(await processItem(db(alice), alice.id, id, { provider, force: true })).toBeNull();
    expect(provider.calls).toHaveLength(1);
  });

  it("reuses results for a link saved again instead of fetching it twice", async () => {
    const url = `https://example.com/article-${randomUUID().slice(0, 8)}`;
    const provider = fakeAi({ overview: "should not be called" });
    const first = await addItem(alice, { original_url: url, canonical_url: url });
    await alice.client
      .from("items")
      .update({
        type: "article",
        title: "The real headline",
        description: "From the page.",
        metadata: { link: { site_name: "Example" }, insights: { summary: "Already read." } },
        enrichment_status: "ready",
        enrichment_fingerprint: fingerprintFor({ url, model: "fake:test-model" }),
      })
      .eq("id", first);
    const kept = {
      page: { parts: [{ title: "Dough" }], features: [] },
      ai: { ...NOTES, remember: ["24 hours"] },
    };
    const { error } = await alice.client.from("item_notes").insert({ item_id: first, ...kept });
    expect(error).toBeNull();

    const second = await addItem(alice, {
      original_url: url,
      canonical_url: url,
      title: "example.com",
    });
    const outcome = await processItem(db(alice), alice.id, second, { provider });
    expect(outcome?.status).toBe("ready");
    expect(provider.calls).toHaveLength(0);
    const item = await getItem(alice, second);
    expect(item).toMatchObject({ type: "article", title: "The real headline" });
    expect(item.metadata.insights.summary).toBe("Already read.");
    expect(await notesOf(alice, second)).toEqual(kept);
  });

  it("never reuses or touches another user's items", async () => {
    const url = "http://127.0.0.1/shared-link";
    const bobs = await addItem(bob, { original_url: url, canonical_url: url });
    await bob.client
      .from("items")
      .update({
        metadata: { insights: { summary: "Bob's private summary" } },
        enrichment_status: "ready",
        enrichment_fingerprint: fingerprintFor({ url, model: null }),
      })
      .eq("id", bobs);

    const alices = await addItem(alice, { original_url: url, canonical_url: url });
    await processItem(db(alice), alice.id, alices, { provider: null });
    const item = await getItem(alice, alices);
    expect(JSON.stringify(item.metadata)).not.toContain("Bob's private summary");

    // Alice can't process (or even see) Bob's item, whatever id she passes.
    const pending = await addItem(bob, { original_url: "https://example.com/bob" });
    expect(await processItem(db(alice), alice.id, pending, { provider: null })).toBeNull();
    expect(await processItem(db(alice), bob.id, pending, { provider: null })).toBeNull();
    const { data } = await bob.client
      .from("items")
      .select("enrichment_status")
      .eq("id", pending)
      .single();
    expect(data?.enrichment_status).toBe("pending");
  });

  it("skips notes and quotes: they're never sent anywhere", async () => {
    const provider = fakeAi({ overview: "no" });
    const id = await addItem(alice, { type: "note", title: "n", description: "my diary" });
    await alice.client.from("items").update({ enrichment_status: "pending" }).eq("id", id);
    const outcome = await processItem(db(alice), alice.id, id, { provider });
    expect(outcome?.status).toBe("skipped");
    expect(provider.calls).toHaveLength(0);
  });
});

describe("notes about a save", () => {
  it("belong to its owner alone", async () => {
    const id = await addItem(alice, { original_url: "https://example.com/notes" });
    const add = await alice.client.from("item_notes").insert({ item_id: id, ai: NOTES as never });
    expect(add.error).toBeNull();

    expect((await bob.client.from("item_notes").select("ai").eq("item_id", id)).data).toEqual([]);
    const change = { ai: { basis: "gossip" } };
    const { data } = await bob.client.from("item_notes").update(change).eq("item_id", id).select();
    expect(data ?? []).toEqual([]);
    const other = await addItem(alice, { original_url: "https://example.com/other" });
    const planted = await bob.client.from("item_notes").insert({ item_id: other, ...change });
    expect(planted.error).not.toBeNull();
    const given = await alice.client
      .from("item_notes")
      .update({ user_id: bob.id } as never)
      .eq("item_id", id);
    expect(given.error?.code).toBe("42501");
    expect((await notesOf(alice, id)).ai).toEqual(NOTES);

    // They go with the save.
    await alice.client.from("items").delete().eq("id", id);
    expect((await notesOf(alice, id)).ai).toBeNull();
  });

  it("are objects of a sensible size", async () => {
    const id = await addItem(alice, { original_url: "https://example.com/size" });
    for (const values of [
      { ai: "text" },
      { page: ["a"] },
      { page: { parts: "x".repeat(70_000) } },
      { ai: { sections: "x".repeat(140_000) } },
    ]) {
      const { error } = await alice.client.from("item_notes").insert({ item_id: id, ...values });
      expect(error?.code).toBe("23514");
    }
  });

  it("have a long side for its page and a short one that's found by searching", async () => {
    const provider = fakeAi({
      overview: "How gluten forms.",
      takeaways: ["Time does the kneading."],
      topics: ["Baking"],
      notes: {
        sections: [
          { title: "Mixing", text: "Just until wet." },
          { title: "Waiting", text: "A day in the cold." },
        ],
        concepts: [{ name: "Zymurgy", meaning: "Fermentation as a science." }],
        remember: ["75 % water"],
        offers: ["Bake without kneading"],
        builtWith: [],
      },
    });
    const bytes = makePdf("Dough needs no kneading if it is given a whole day to rest instead.");
    const id = await addUpload(alice, {
      bytes,
      mime: "application/pdf",
      ext: "pdf",
      kind: "document",
    });
    await processItem(db(alice), alice.id, id, { provider });

    // Its words were readable, so the file itself stayed here.
    expect(provider.calls[0]).toMatchObject({ basis: "document", pdf: null });
    expect(provider.calls[0].text).toMatch(/no kneading/);
    const { ai } = await notesOf(alice, id);
    expect(ai).toMatchObject({ basis: "document", partial: false, remember: ["75 % water"] });
    expect(ai?.sections).toHaveLength(2);
    const { metadata } = await getItem(alice, id);
    expect(metadata.insights).toMatchObject({
      summary: "How gluten forms.",
      key_points: ["Time does the kneading."],
      keywords: ["Baking"],
      concepts: ["Zymurgy"],
    });
    expect(JSON.stringify(metadata)).not.toContain("A day in the cold");
    const found = await alice.client.rpc("search_library", { p_terms: ["zymurgy"] });
    expect(found.data?.map((row) => row.id)).toEqual([id]);

    // A failure later on doesn't take them away.
    await alice.client.from("items").update({ enrichment_status: "pending" }).eq("id", id);
    const broken = fakeAi(new AiError("The AI service is busy. Try again in a moment.", true));
    await processItem(db(alice), alice.id, id, { provider: broken, force: true });
    expect((await notesOf(alice, id)).ai).toEqual(ai);
    expect((await getItem(alice, id)).metadata.insights.summary).toBe("How gluten forms.");
  });
});

describe("text someone adds themselves", () => {
  const url = "http://127.0.0.1/reel";
  const caption = "Soak the lentils overnight, then grind them with the rice until it's smooth.";
  const withCaption = async (user: User) => {
    const id = await addItem(user, {
      original_url: url,
      canonical_url: url,
      title: "My secret title",
      description: "My own words",
      notes: "For mum's birthday",
    });
    const { error } = await user.client
      .from("item_extracts")
      .insert({ item_id: id, kind: "post", content: caption, by_hand: true });
    expect(error).toBeNull();
    return id;
  };

  it("is what the notes are made from, and nothing else of theirs is sent", async () => {
    const id = await withCaption(alice);
    const provider = fakeAi({ type: "recipe", overview: "Dosa batter." });
    const outcome = await processItem(db(alice), alice.id, id, { provider });
    expect(outcome).toEqual({ status: "ready", message: null });
    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0]).toMatchObject({ basis: "post", text: caption, title: null });
    expect(JSON.stringify(provider.calls[0])).not.toMatch(/secret|own words|birthday/);
    expect((await notesOf(alice, id)).ai?.basis).toBe("post");

    // Reading it again leaves the text as it was added.
    await alice.client.from("items").update({ enrichment_status: "pending" }).eq("id", id);
    await processItem(db(alice), alice.id, id, { provider, force: true });
    const { data } = await alice.client
      .from("item_extracts")
      .select("content, by_hand")
      .eq("item_id", id)
      .single();
    expect(data).toEqual({ content: caption, by_hand: true });
  });

  it("isn't given to a service that may keep it, and neither are files", async () => {
    const provider = fakeAi({ overview: "Not for me." }, { seesOwn: false, vendor: "google" });
    const link = await withCaption(bob);
    await processItem(db(bob), bob.id, link, { provider });
    const file = await addUpload(bob, {
      bytes: makePng(),
      mime: "image/png",
      ext: "png",
      kind: "image",
    });
    const outcome = await processItem(db(bob), bob.id, file, { provider });
    expect(outcome).toMatchObject({ status: "skipped" });
    expect(outcome?.message).toMatch(/your own files aren't given to it/);
    expect((await getItem(bob, file)).metadata.enrichment.ai).toBe("kept_private");
    expect(provider.calls).toHaveLength(0);
  });

  it("is no way around who owns a save", async () => {
    const id = await addItem(alice, { original_url: url });
    const planted = await bob.client
      .from("item_extracts")
      .insert({ item_id: id, kind: "post", content: caption, by_hand: true });
    expect(planted.error).not.toBeNull();
  });
});
