import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { normalizeDetails, type ItemDetails } from "@/features/library/details";
import { isItemType, type ItemType } from "@/features/library/item-types";
import { changeItem } from "@/features/library/item-write";
import { youtubeId } from "@/features/library/links";
import { ITEM_ASSETS_BUCKET } from "@/features/library/storage";
import { isMediaType, type MediaType } from "@/features/library/tracker-schema";
import { findNamedWork } from "@/features/lookup/named";
import { findNamedPlace } from "@/features/places/search/locate";
import { logger } from "@/lib/logger";
import type { Json, TablesUpdate } from "@/lib/supabase/database.types";
import type { createClient } from "@/lib/supabase/server";
import {
  AiError,
  AiLimitError,
  chooseProvider,
  getAiProviders,
  UnwatchableError,
  type AiProvider,
  type AnalysisInput,
} from "./ai/provider";
import type { Analysis } from "./ai/schema";
import {
  extractLink,
  minutesToRead,
  readLinkedPdf,
  readPaperPage,
  readPaperPdf,
  type LinkExtraction,
} from "./extract-link";
import { asObject, mergeResults, type EnrichmentResults, type ItemContent } from "./merge";
import { hasPageNotes, type AiNotes, type Basis, type PageNotes } from "./notes";
import { readPdf, type PdfInfo } from "./pdf";
import { storeFoundPicture, storePreviewImage } from "./preview";
import { readLink } from "./read-link";
import { detailsForType } from "./structured";

/**
 * Background processing of one saved item ("enrichment"):
 *   claim → read the link or file → (optional) AI analysis → write results.
 *
 * Runs as the signed-in user with their own Supabase client, so Row Level
 * Security applies to every read and write. Only explicitly listed content
 * columns are ever written; ownership and privacy fields are never touched.
 * Fields the user has set or corrected (`locked_fields`) are never changed.
 */

type Db = Awaited<ReturnType<typeof createClient>>;

/** Part of every fingerprint, so results of an older way of reading aren't copied. */
const PIPELINE_VERSION = 2;
/** A "processing" claim older than this is considered abandoned. */
export const STALE_AFTER_MS = 6 * 60 * 1000;
const MAX_PDF_FOR_AI = 15 * 1024 * 1024;
const MAX_IMAGE_FOR_AI = 3.5 * 1024 * 1024;
/** With fewer characters than this there's nothing to make notes of. */
const ENOUGH_WORDS = 60;
/** The most text that's kept of anything. */
const TEXT_MAX = 100_000;

const ITEM_FIELDS =
  "id, type, title, description, original_url, canonical_url, source, metadata, locked_fields, enrichment_status, enrichment_attempts, enrichment_started_at, enrichment_fingerprint, deleted_at, item_assets(id, kind, storage_path, mime_type, byte_size, width, height, file_name)";

interface Asset {
  id: string;
  kind: string;
  storage_path: string;
  mime_type: string;
  byte_size: number | null;
}

/** Work currently running in this server process (extra guard on top of the DB claim). */
const running = new Set<string>();

export function fingerprintFor(parts: {
  url?: string | null;
  file?: string | null;
  /** Text the person added themselves. */
  text?: string | null;
  model: string | null;
}) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        v: PIPELINE_VERSION,
        url: parts.url ?? null,
        file: parts.file ?? null,
        ...(parts.text ? { text: parts.text } : {}),
        model: parts.model,
      }),
    )
    .digest("hex");
}

function stripNulls(value: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== null && v !== undefined && v !== ""),
  ) as Record<string, Json>;
}

/** Types an automatic classification may move a link to. */
function chooseType(current: ItemType, candidates: (ItemType | null | undefined)[]) {
  for (const candidate of candidates) {
    if (candidate && candidate !== "note" && candidate !== "quote") return candidate;
  }
  return current;
}

/** What a video isn't, whatever it's about. */
const NOT_A_VIDEO = new Set<ItemType>([
  "article",
  "website",
  "social_post",
  "guide",
  "image",
  "pdf",
]);

/** The type a link's page itself leaves no doubt about. */
function certainType(link: LinkExtraction | null): ItemType | null {
  if (link?.repository) return "website";
  if (link?.paper) return "article";
  return link?.pdf ? "pdf" : null;
}

/** What it is that could be read of a link. */
function basisOf(link: LinkExtraction): Basis {
  switch (link.textKind) {
    case "article":
      return link.paper ? "document" : "article";
    case "post":
    case "readme":
    case "description":
      return link.textKind;
    case "pdf_text":
      return "document";
  }
  if (link.paper) return "abstract";
  return link.seconds !== null && link.description ? "description" : "preview";
}

/** There's something to make notes of. */
function hasSubstance({ image, pdf, video, text, description }: AnalysisInput) {
  return Boolean(image || pdf || video || (text ?? description ?? "").length >= ENOUGH_WORDS);
}

async function download(db: Db, asset: Asset) {
  const { data, error } = await db.storage.from(ITEM_ASSETS_BUCKET).download(asset.storage_path);
  if (error || !data)
    throw new Error(`Couldn't read the uploaded file: ${error?.message ?? "missing"}`);
  return Buffer.from(await data.arrayBuffer());
}

/**
 * Saves an item's readable text. Update-then-insert rather than an upsert:
 * an upsert would also rewrite `item_id`, which clients may never update.
 */
async function saveExtract(
  db: Db,
  itemId: string,
  values: { kind: string; content: string; source_url: string | null },
) {
  const { data, error } = await db
    .from("item_extracts")
    .update(values)
    .eq("item_id", itemId)
    .eq("by_hand", false)
    .select("item_id");
  if (!error && data?.length) return;
  const inserted = await db.from("item_extracts").insert({ item_id: itemId, ...values });
  // Taken: the person has added a text of their own meanwhile, which stays.
  if (inserted.error && inserted.error.code !== "23505") {
    logger.error("Enrichment: saving text failed", {
      code: inserted.error.code,
      message: inserted.error.message,
    });
  }
}

/** Saves what it's about, in parts. What isn't given stays as it was. */
async function saveNotes(db: Db, itemId: string, notes: { page?: PageNotes; ai?: AiNotes }) {
  const values = {
    ...(notes.page ? { page: notes.page as unknown as Json } : {}),
    ...(notes.ai ? { ai: notes.ai as unknown as Json } : {}),
  };
  if (!Object.keys(values).length) return;
  const { data, error } = await db
    .from("item_notes")
    .update(values)
    .eq("item_id", itemId)
    .select("item_id");
  if (!error && data?.length) return;
  if (!notes.ai && !hasPageNotes(notes.page ?? null)) return;
  const inserted = await db.from("item_notes").insert({ item_id: itemId, ...values });
  if (inserted.error) {
    logger.error("Enrichment: saving notes failed", {
      code: inserted.error.code,
      message: inserted.error.message,
    });
  }
}

/** Something that has no link and no file: all there is to go by is its name and a few details. */
interface NamedItem {
  id: string;
  title: string;
  description: string | null;
  metadata: Json;
}

const knownDetails = (item: NamedItem) => asObject(asObject(item.metadata).details) as ItemDetails;

/** The poster or cover of a film, show, book or game, and what's missing about it. */
async function identify(
  db: Db,
  userId: string,
  type: MediaType,
  item: NamedItem,
  hasCover: boolean,
): Promise<EnrichmentResults | null> {
  const known = knownDetails(item);
  const work = await findNamedWork(type, item.title, known);
  if (!work) return null;
  const { url, source, imageUrl } = work;
  const size =
    imageUrl && !hasCover
      ? await storeFoundPicture(db, userId, item.id, imageUrl).catch(() => null)
      : null;
  return {
    page: { url, source },
    ...(item.description ? {} : { description: work.description }),
    // What it said already is what the person saw when they kept it.
    details: { values: { ...normalizeDetails(type, work.details), ...known }, partial: true },
    ...(size ? { thumbnail: { ...size, credit: source, credit_url: url } as Json } : {}),
  };
}

/** Where a place with this name and town is, how to reach it, and a photo of it. */
async function locate(
  db: Db,
  userId: string,
  item: NamedItem,
  hasPhoto: boolean,
): Promise<EnrichmentResults | null> {
  const known = knownDetails(item);
  const place = await findNamedPlace(item.title, known);
  if (!place) return null;
  const { photo } = place;
  const size =
    photo && !hasPhoto
      ? await storePreviewImage(db, userId, item.id, photo.url).catch(() => null)
      : null;
  return {
    details: { values: { ...place.details, ...known }, partial: true },
    ...(photo && size
      ? { thumbnail: { ...size, credit: photo.credit, credit_url: photo.link } as Json }
      : {}),
  };
}

interface Outcome {
  status: "ready" | "partial" | "failed" | "skipped";
  message: string | null;
}

/**
 * Copies finished results from another item of the same person that has the
 * same content (same link or file), so identical content isn't processed twice.
 */
async function reuseResults(db: Db, userId: string, itemId: string, fingerprint: string) {
  const { data: twin } = await db
    .from("items")
    .select(
      "id, type, title, description, metadata, enrichment_status, enrichment_error, item_assets(kind, storage_path, mime_type, byte_size, width, height)",
    )
    .eq("user_id", userId)
    .eq("enrichment_fingerprint", fingerprint)
    .eq("enrichment_status", "ready")
    .neq("id", itemId)
    .limit(1)
    .maybeSingle();
  return twin;
}

/** A paper's page has its abstract. Many can be read from start to end on another one. */
async function withWholePaper(link: LinkExtraction, url: string): Promise<LinkExtraction> {
  try {
    const whole = await readPaperPage(url);
    if (!whole) return link;
    const { address, text, parts } = whole;
    return {
      ...link,
      text,
      textKind: "article",
      minutes: minutesToRead(text),
      page: { ...link.page, parts, address },
    };
  } catch {
    // Older ones have no such page.
    return link;
  }
}

/**
 * What a model needs and a preview doesn't: all of a paper instead of its
 * abstract, and a scanned PDF itself, whose words can't be read here.
 */
async function inFull(
  link: LinkExtraction,
  url: string,
  aiInput: AnalysisInput,
): Promise<LinkExtraction> {
  if (link.text || !(link.paper?.pdfUrl || link.pdf)) return link;
  try {
    const file = link.pdf ? await readLinkedPdf(url) : await readPaperPdf(link.paper!.pdfUrl!);
    if (!file) return link;
    if (file.text) {
      return {
        ...link,
        text: file.text,
        textKind: "pdf_text",
        minutes: minutesToRead(file.text),
      };
    }
    if (file.bytes.length <= MAX_PDF_FOR_AI) {
      aiInput.pdf = { base64: file.bytes.toString("base64") };
    }
  } catch (error) {
    logger.info("Enrichment: only the page of a document was read", {
      message: error instanceof Error ? error.message : String(error),
    });
  }
  return link;
}

/**
 * What to put on an item: what its page or file says, and what the notes add
 * once there are any. `item` is the save as this run last left it.
 */
function resultsOf({
  item,
  savedAs,
  link,
  pdf,
  analysis,
  provider,
}: {
  item: ItemContent;
  /** The type it was saved with. */
  savedAs: ItemType;
  link: LinkExtraction | null;
  pdf: PdfInfo | null;
  analysis: Analysis | null;
  provider: AiProvider | null;
}): EnrichmentResults {
  const results: EnrichmentResults = {};
  const locked = new Set(item.locked_fields ?? []);
  const isUpload = !link;
  const structured = link?.structured ?? null;
  const isVideo = link?.seconds != null || structured?.type === "video";
  const aiType =
    analysis && analysis.confidence >= 0.6 && !(isVideo && NOT_A_VIDEO.has(analysis.type))
      ? analysis.type
      : null;
  const type: ItemType =
    locked.has("type") || isUpload
      ? savedAs
      : chooseType(savedAs, [certainType(link), aiType, structured?.type, link?.typeHint]);
  if (type !== item.type) results.type = type;

  if (!locked.has("title")) {
    const better =
      link?.title ?? pdf?.title ?? (isUpload || !link?.found ? analysis?.title : null) ?? null;
    if (better && better !== item.title) results.title = better.slice(0, 300);
  }
  if (!locked.has("description")) {
    const description = link?.description ?? null;
    if (description && description !== item.description) results.description = description;
  }

  if (!locked.has("details")) {
    // Uploads keep their type, but details follow the suggested type, so
    // accepting the suggestion (e.g. a recipe screenshot) shows them at once.
    const detailsType = isUpload && aiType ? aiType : type;
    const page: ItemDetails = structured ? detailsForType(type, structured) : {};
    const fromAi: ItemDetails = analysis ? normalizeDetails(detailsType, analysis.details) : {};
    const extra: Record<string, unknown> = {};
    if (type === "article" || type === "social_post") {
      extra.author = link?.author;
      extra.published = link?.publishedAt?.slice(0, 10);
    }
    if (type === "video") {
      extra.creator = link?.author;
      extra.published = link?.publishedAt?.slice(0, 10);
    }
    // The page's own data wins over AI where both have a value.
    const details = { ...normalizeDetails(detailsType, extra), ...fromAi, ...page };
    results.details = { values: details, partial: !analysis };
  }

  // A page that couldn't be read this time doesn't erase what it said before.
  if (link && (link.found || !asObject(item.metadata).link)) {
    results.link = stripNulls({
      site_name: link.siteName,
      author: link.author,
      published_at: link.publishedAt,
      favicon_url: link.faviconUrl,
      image_url: link.imageUrl,
      embed_provider: link.embedProvider,
      start_seconds: link.startSeconds,
      transcript: link.transcript as Json,
      topics: link.topics.length ? link.topics : null,
      minutes: link.minutes,
      seconds: link.seconds,
      repository: link.repository && stripNulls({ ...link.repository }),
      paper: link.paper && stripNulls({ ...link.paper, abstract: null }),
    });
  }
  const document = pdf ?? link?.pdf;
  if (document) {
    results.document = stripNulls({
      page_count: document.pageCount,
      author: document.author,
      title: document.title,
    });
  }
  const insights = stripNulls({
    summary: analysis?.overview ?? null,
    summary_source: analysis?.overview ? "ai" : null,
    key_points: analysis?.takeaways.length ? analysis.takeaways : null,
    keywords: analysis?.topics.length ? analysis.topics : null,
    // Only their names, for finding it again; what they mean is in the notes.
    concepts: analysis?.notes.concepts.length
      ? analysis.notes.concepts.map(({ name }) => name)
      : null,
    suggested_tags: analysis?.suggestedTags.length ? analysis.suggestedTags : null,
    suggested_type: analysis?.type ?? null,
    confidence: analysis ? Math.round(analysis.confidence * 100) / 100 : null,
    provider: provider && analysis ? provider.id : null,
    model: provider && analysis ? (analysis.model ?? provider.model) : null,
    generated_at: analysis ? new Date().toISOString() : null,
  });
  results.insights = { values: insights, analyzed: Boolean(analysis) };
  return results;
}

export async function processItem(
  db: Db,
  userId: string,
  itemId: string,
  options: { force?: boolean; provider?: AiProvider | null } = {},
): Promise<Outcome | null> {
  if (running.has(itemId)) return null;
  running.add(itemId);
  try {
    return await run(db, userId, itemId, options);
  } finally {
    running.delete(itemId);
  }
}

async function run(
  db: Db,
  userId: string,
  itemId: string,
  options: { force?: boolean; provider?: AiProvider | null },
): Promise<Outcome | null> {
  const { data: item } = await db
    .from("items")
    .select(ITEM_FIELDS)
    .eq("id", itemId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!item || item.deleted_at) return null;

  const staleBefore = Date.now() - STALE_AFTER_MS;
  const claimable =
    item.enrichment_status === "pending" ||
    (item.enrichment_status === "processing" &&
      (!item.enrichment_started_at ||
        new Date(item.enrichment_started_at).getTime() < staleBefore));
  if (!claimable) return null;

  // Atomic claim: succeeds for exactly one worker (attempt count must be unchanged).
  const attempt = Math.min(50, item.enrichment_attempts + 1);
  const { data: claimed } = await db
    .from("items")
    .update({
      enrichment_status: "processing",
      enrichment_started_at: new Date().toISOString(),
      enrichment_attempts: attempt,
      enrichment_error: null,
    })
    .eq("id", itemId)
    .eq("user_id", userId)
    .eq("enrichment_status", item.enrichment_status)
    .eq("enrichment_attempts", item.enrichment_attempts)
    .select("id");
  if (!claimed?.length) return null;

  /** The save as this run last left it. Whatever differs from that later is the person's own. */
  let known: ItemContent = item;

  /**
   * Writes to the item, unless this claim was given up on and someone else is
   * processing it by now. Results are put on the item as it is at this moment,
   * not as it was when reading started.
   */
  const write = (results: EnrichmentResults | undefined, progress: TablesUpdate<"items">) =>
    changeItem(db, userId, itemId, (current) =>
      current.enrichment_status !== "processing" || current.enrichment_attempts !== attempt
        ? { refuse: "superseded" as const }
        : { update: { ...(results ? mergeResults(current, known, results) : {}), ...progress } },
    );

  /** Shows what's been found so far, while the rest takes its time. False when it's no longer ours. */
  const show = async (results: EnrichmentResults) => {
    const shown = await write(results, {});
    if (shown.status === "saved") {
      const { type, title, description } = mergeResults(shown.before, known, results);
      known = {
        ...known,
        type: type ?? known.type,
        title: title ?? known.title,
        description: description ?? known.description,
      };
    }
    return shown.status !== "refused" && shown.status !== "gone";
  };

  /** Writes how it ended. */
  const finish = async (outcome: Outcome, results?: EnrichmentResults, fingerprint?: string) => {
    const save = (withResults: boolean) =>
      write(withResults ? results : undefined, {
        enrichment_status: withResults ? outcome.status : "failed",
        enrichment_error: withResults
          ? (outcome.message?.slice(0, 300) ?? null)
          : "The details that were found couldn't be saved.",
        enriched_at: new Date().toISOString(),
        ...(withResults && fingerprint ? { enrichment_fingerprint: fingerprint } : {}),
      });
    const saved = await save(true);
    if (saved.status === "failed") {
      logger.error("Enrichment: saving results failed", {
        code: saved.error.code,
        message: saved.error.message,
      });
      // Otherwise it would look busy, and be picked up again, forever.
      await save(false);
    }
    return outcome;
  };

  try {
    const type = isItemType(item.type) ? item.type : "website";
    if (type === "note" || type === "quote") {
      // Your own words stay with you: notes and quotes aren't sent anywhere.
      return finish({ status: "skipped", message: null });
    }

    const locked = new Set(item.locked_fields ?? []);
    const assets = (item.item_assets ?? []) as Asset[];
    const original = assets.find((asset) => asset.kind === "image" || asset.kind === "document");
    const hasThumbnail = assets.some((asset) => asset.kind === "thumbnail");
    const providers =
      options.provider === undefined
        ? await getAiProviders()
        : options.provider
          ? [options.provider]
          : [];
    const linkUrl = item.canonical_url ?? item.original_url;
    if (!linkUrl && !original) {
      const found =
        type === "place"
          ? await locate(db, userId, item, hasThumbnail)
          : isMediaType(type)
            ? await identify(db, userId, type, item, hasThumbnail)
            : null;
      return finish({ status: found ? "ready" : "skipped", message: null }, found ?? undefined);
    }

    // A transcript or caption the person added is worth more than what a page shows to robots.
    const { data: own } = await db
      .from("item_extracts")
      .select("kind, content")
      .eq("item_id", itemId)
      .eq("by_hand", true)
      .maybeSingle();

    const fingerprint = fingerprintFor({
      url: original ? null : linkUrl,
      file: original?.storage_path ?? null,
      text: own?.content,
      model: providers.map((one) => `${one.id}:${one.model}`).join("+") || null,
    });

    // Same content as before and nothing new to try: keep the existing results.
    if (
      !options.force &&
      item.enrichment_fingerprint === fingerprint &&
      item.enrichment_status !== "pending"
    ) {
      return finish({ status: "ready", message: null });
    }

    // Same link saved before: copy those results instead of fetching again.
    if (!original && !options.force) {
      const twin = await reuseResults(db, userId, itemId, fingerprint);
      if (twin) {
        const results: EnrichmentResults = {};
        const twinMeta = asObject(twin.metadata);
        if (isItemType(twin.type)) results.type = twin.type;
        results.title = twin.title;
        results.description = twin.description;
        results.details = { values: asObject(twinMeta.details) as ItemDetails, partial: false };
        if (twinMeta.link !== undefined) results.link = asObject(twinMeta.link);
        if (twinMeta.insights !== undefined) {
          results.insights = { values: asObject(twinMeta.insights), analyzed: true };
        }
        if (twinMeta.enrichment !== undefined) results.enrichment = twinMeta.enrichment;
        const twinThumb = (twin.item_assets ?? []).find((asset) => asset.kind === "thumbnail");
        if (twinThumb && !hasThumbnail && !locked.has("cover")) {
          const path = `${userId}/${itemId}/preview-${randomUUID().slice(0, 8)}.${twinThumb.storage_path.split(".").pop()}`;
          const copied = await db.storage
            .from(ITEM_ASSETS_BUCKET)
            .copy(twinThumb.storage_path, path);
          if (!copied.error) {
            const { error: recordError } = await db.from("item_assets").insert({
              item_id: itemId,
              kind: "thumbnail",
              storage_path: path,
              mime_type: twinThumb.mime_type,
              byte_size: twinThumb.byte_size,
              width: twinThumb.width,
              height: twinThumb.height,
            });
            if (recordError) await db.storage.from(ITEM_ASSETS_BUCKET).remove([path]);
            else if (twinMeta.thumbnail !== undefined) results.thumbnail = twinMeta.thumbnail;
          }
        }
        const { data: twinText } = await db
          .from("item_extracts")
          .select("kind, content, source_url")
          .eq("item_id", twin.id)
          .maybeSingle();
        if (twinText && !own) await saveExtract(db, itemId, twinText);
        const { data: twinNotes } = await db
          .from("item_notes")
          .select("page, ai")
          .eq("item_id", twin.id)
          .maybeSingle();
        if (twinNotes) {
          await saveNotes(db, itemId, {
            page: (twinNotes.page ?? undefined) as PageNotes | undefined,
            ai: (twinNotes.ai ?? undefined) as AiNotes | undefined,
          });
        }
        return finish({ status: "ready", message: null }, results, fingerprint);
      }
    }

    // ---- 1. Read the content, and see who may make notes of it ---------------
    let link: LinkExtraction | null = null;
    let pdf: PdfInfo | null = null;
    let pageProblem: string | null = null;
    let aiProblem: string | null = null;
    let provider: AiProvider | null = null;
    const aiInput: AnalysisInput = {
      currentType: type,
      basis: "preview",
      url: linkUrl,
      source: null,
      title: null,
      author: null,
      description: null,
      text: null,
      parts: [],
      topics: [],
      knownDetails: null,
      image: null,
      pdf: null,
      video: null,
    };

    if (original) {
      provider = providers.find((one) => one.seesOwn) ?? null;
      const bytes = await download(db, original);
      aiInput.title = item.title;
      aiInput.description = item.description;
      if (original.kind === "document") {
        pdf = await readPdf(bytes);
        aiInput.basis = "document";
        aiInput.text = pdf.text;
        // The file itself only when its words can't be read right here (a scan).
        if (!pdf.text && bytes.length <= MAX_PDF_FOR_AI) {
          aiInput.pdf = { base64: bytes.toString("base64") };
        }
      } else {
        aiInput.basis = "image";
        // Prefer the original for legible text; fall back to the small preview.
        const usable = ["image/jpeg", "image/png", "image/gif", "image/webp"].includes(
          original.mime_type,
        );
        let imageBytes = usable && bytes.length <= MAX_IMAGE_FOR_AI ? bytes : null;
        let mediaType = original.mime_type;
        if (!imageBytes) {
          const thumb = assets.find((asset) => asset.kind === "thumbnail");
          if (thumb) {
            imageBytes = await download(db, thumb);
            mediaType = thumb.mime_type;
          }
        }
        if (imageBytes) {
          aiInput.image = {
            mediaType: mediaType as "image/jpeg",
            base64: imageBytes.toString("base64"),
          };
        }
      }
    } else if (linkUrl) {
      link = await (options.force ? extractLink(linkUrl) : readLink(linkUrl));
      if (link.unlisted === null) link = await extractLink(linkUrl);
      if (!link.found) pageProblem = link.notes[0] ?? "No details could be read from this link.";
      const video = link.found && link.embedProvider === "YouTube" ? youtubeId(linkUrl) : null;
      const choice = chooseProvider(providers, {
        ownText: Boolean(own),
        video: Boolean(video),
        unlisted: link.unlisted,
        optOut: link.aiOptOut,
      });
      provider = choice.provider;
      // Its page would say what it's about, and that everyone may see it.
      if (providers.length && link.unlisted === null && choice.uses === "page") {
        provider = null;
        aiProblem = `${link.siteName}'s page about it couldn't be read just now.`;
      }
      if (link.paper && !link.text) link = await withWholePaper(link, linkUrl);
      if (provider && choice.uses === "page") link = await inFull(link, linkUrl, aiInput);

      // Only what the page says: the person's own words stay here.
      Object.assign(aiInput, {
        basis: basisOf(link),
        source: link.siteName,
        title: link.title,
        author: link.author,
        description: link.description,
        text: link.text,
        parts: link.page.parts,
        topics: link.topics,
        knownDetails: link.structured ? detailsForType(type, link.structured) : null,
      } satisfies Partial<AnalysisInput>);
      if (choice.uses === "own" && own) {
        aiInput.basis = own.kind === "transcript" || own.kind === "post" ? own.kind : "article";
        aiInput.text = own.content;
      }
      if (choice.uses === "video") {
        aiInput.basis = "video";
        aiInput.video = {
          url: `https://www.youtube.com/watch?v=${video}`,
          seconds: link.seconds,
        };
      }
    }

    // ---- 2. Keep what it says itself ---------------------------------------------
    const isUpload = Boolean(original);
    const extract = pdf?.text
      ? { kind: "pdf_text", content: pdf.text }
      : link?.text
        ? { kind: link.textKind ?? "article", content: link.text }
        : null;
    if (extract && !own) {
      await saveExtract(db, itemId, {
        kind: extract.kind,
        content: extract.content.slice(0, TEXT_MAX),
        source_url: linkUrl,
      });
    }
    if (link?.found) await saveNotes(db, itemId, { page: link.page });
    let thumbnail: Json | undefined;
    if (link?.imageUrl && !hasThumbnail && !locked.has("cover")) {
      try {
        const size = await storePreviewImage(db, userId, itemId, link.imageUrl);
        if (size) thumbnail = size as unknown as Json;
      } catch (error) {
        logger.info("Enrichment: preview image skipped", {
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    /** All there is to put on the item, with or without notes, and what came of making them. */
    const resultsWith = (analysis: Analysis | null, ai: string, from?: Date) => ({
      ...resultsOf({ item: known, savedAs: type, link, pdf, analysis, provider }),
      ...(thumbnail === undefined ? {} : { thumbnail }),
      enrichment: stripNulls({
        text_kind:
          own?.kind ?? (analysis?.visibleText && aiInput.image ? "image_text" : extract?.kind),
        notes: link?.notes.length ? link.notes : null,
        ai,
        // From when on it's worth asking again (see `takeWaiting`).
        ai_from: from?.toISOString(),
      }),
    });

    // ---- 3. AI analysis (optional) ------------------------------------------------
    let analysis: Analysis | null = null;
    /** The service can't take it now. */
    let later: AiLimitError | null = null;
    if (provider && hasSubstance(aiInput)) {
      // Reading a page takes seconds, notes about it a minute. Nobody has to wait for both.
      const found = resultsWith(null, "making");
      if (!(await show({ ...found, insights: undefined }))) return null;
      try {
        try {
          analysis = await provider.analyze(aiInput);
        } catch (error) {
          if (!(error instanceof UnwatchableError && link)) throw error;
          // What its maker wrote about the video is something to go by, too.
          Object.assign(aiInput, { video: null, basis: basisOf(link) });
          if (link.aiOptOut.includes(provider.vendor) || !hasSubstance(aiInput)) throw error;
          analysis = await provider.analyze(aiInput);
        }
      } catch (error) {
        if (error instanceof AiLimitError) later = error;
        else aiProblem = error instanceof AiError ? error.message : "AI analysis failed.";
        logger[later ? "info" : "error"]("Enrichment: AI analysis failed", {
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // ---- 4. Keep what the notes add --------------------------------------------------
    if (analysis?.visibleText && aiInput.image && !own) {
      await saveExtract(db, itemId, {
        kind: "image_text",
        content: analysis.visibleText.slice(0, TEXT_MAX),
        source_url: linkUrl,
      });
    }
    if (analysis) {
      const partial = analysis.partial || (aiInput.text?.length ?? 0) >= TEXT_MAX;
      await saveNotes(db, itemId, { ai: { ...analysis.notes, basis: aiInput.basis, partial } });
    }
    const results = resultsWith(
      analysis,
      !providers.length
        ? "not_configured"
        : analysis
          ? "done"
          : later
            ? later.overrun
              ? "busy"
              : "waiting"
            : aiProblem
              ? "failed"
              : provider
                ? "too_little"
                : isUpload || link?.unlisted
                  ? "kept_private"
                  : "site_opted_out",
      later?.until,
    );

    // ---- 5. Status ------------------------------------------------------------------
    // ready: everything that applies worked. partial: the item is saved and
    // something useful was kept, but a step couldn't complete (for example a
    // site that only shows posts to signed-in visitors). failed: a temporary
    // problem (timeout, unreachable site, AI error) where retrying may help.
    const pageOk = isUpload || Boolean(link?.found || own);
    let outcome: Outcome;
    if (isUpload && !provider) {
      outcome =
        pdf?.text || pdf?.title
          ? { status: "ready", message: null }
          : {
              status: "skipped",
              message: providers.length
                ? "The AI service in use may keep what it's sent, so your own files aren't given to it."
                : "Reading images and scanned documents needs AI, which isn't set up on this server.",
            };
    } else if (pageOk) {
      outcome = aiProblem
        ? { status: "partial", message: aiProblem }
        : { status: "ready", message: null };
    } else if (analysis) {
      outcome = { status: "partial", message: pageProblem };
    } else if (link?.retryable || aiProblem) {
      outcome = { status: "failed", message: pageProblem ?? aiProblem };
    } else {
      outcome = { status: "partial", message: pageProblem };
    }
    // Without its notes it isn't done yet, so nothing is copied from it either.
    const done = outcome.status === "ready" && !later;
    return finish(outcome, results, done ? fingerprint : undefined);
  } catch (error) {
    logger.error("Enrichment: processing failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    return finish({ status: "failed", message: "Something went wrong while reading this item." });
  }
}
