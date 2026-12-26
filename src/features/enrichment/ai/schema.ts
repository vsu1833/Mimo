import { z } from "zod";
import { DETAIL_FIELDS, normalizeDetails, type ItemDetails } from "@/features/library/details";
import { ITEM_TYPES, type ItemType } from "@/features/library/item-types";
import { cleanText, SUMMARY_MAX } from "@/features/library/schema";
import { logger } from "@/lib/logger";
import { secondsOf, type AiNotes } from "../notes";
import type { AnalysisInput } from "./provider";

/**
 * The shape an AI provider must return. Services that hold a model to a schema
 * allow only a few fields that may be null, so what's missing is an empty list
 * or an empty text. The answer is validated against this, cleaned, and checked
 * against what the model was given before anything is stored.
 */

/** Details that are one short text, whichever type they belong to. */
const FACTS = [
  ...new Set(
    Object.values(DETAIL_FIELDS)
      .flat()
      .filter(({ kind }) => kind === "text")
      .map(({ key }) => key),
  ),
];

const texts = z.array(z.string());

// In lists of objects, the last field is the short one: models end them reliably that way.
export const analysisSchema = z.object({
  type: z.enum(ITEM_TYPES),
  confidence: z.number(),
  title: z.string().nullable(),
  overview: z.string(),
  takeaways: texts,
  sections: z.array(z.object({ title: z.string(), text: z.string(), at: z.string() })),
  concepts: z.array(z.object({ meaning: z.string(), name: z.string() })),
  remember: texts,
  offers: texts,
  built_with: texts,
  topics: texts,
  tags: texts,
  visible_text: z.string().nullable(),
  facts: z.array(z.object({ value: z.string(), key: z.enum(FACTS) })),
  ingredients: texts,
  instructions: texts,
  exercises: texts,
  steps: texts,
});

export type RawAnalysis = z.infer<typeof analysisSchema>;

export interface Analysis {
  type: ItemType;
  confidence: number;
  title: string | null;
  /** The gist, in a few sentences. */
  overview: string | null;
  takeaways: string[];
  topics: string[];
  suggestedTags: string[];
  visibleText: string | null;
  details: ItemDetails;
  notes: Omit<AiNotes, "basis" | "partial">;
  /** Only the first part of what was there could be given to the model. */
  partial: boolean;
  /** The model that answered, where that isn't the provider's usual one. */
  model?: string;
}

/** A model's answer as it came, or null when it isn't what was agreed. */
export function readAnswer(answer: string): RawAnalysis | null {
  let wrong: string[];
  try {
    const { data, error } = analysisSchema.safeParse(JSON.parse(answer));
    if (data) return data;
    wrong = error.issues.map(({ path, code }) => `${path.join(".")}: ${code}`);
  } catch {
    wrong = ["not JSON"];
  }
  // Only what was wrong with it: the answer itself is about something private.
  logger.info("An AI answer wasn't in the agreed form", { wrong, length: answer.length });
  return null;
}

/** One line without markup, ended at a word if it's too long. */
function line(value: string | null | undefined, max: number) {
  const text = cleanText(value ?? "")
    .replace(/\s+/g, " ")
    .replace(/^[-*•]\s+/, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .trim();
  if (text.length <= max) return text;
  const room = text.slice(0, max - 1);
  return `${room.slice(0, Math.max(room.lastIndexOf(" "), max * 0.6)).trimEnd()}…`;
}

/** Up to `count` of them, none twice. */
function lines(values: string[], count: number, max: number) {
  const seen = new Map<string, string>();
  for (const value of values) {
    const text = line(value, max);
    if (text && !seen.has(text.toLowerCase())) seen.set(text.toLowerCase(), text);
  }
  return [...seen.values()].slice(0, count);
}

/** Facts that are easy to invent; kept only if they appear in the source. */
const VERIFIED_KEYS = [
  "price",
  "latitude",
  "longitude",
  "phone",
  "website",
  "year",
  "isbn",
  "pages",
  "seasons",
  "start_date",
  "end_date",
];

function appearsIn(value: string, source: string) {
  const normalize = (text: string) => text.toLowerCase().replace(/[\s,]+/g, "");
  const needle = normalize(value)
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/\/$/, "");
  if (!needle) return false;
  if (normalize(source).includes(needle)) return true;
  // Numbers: every digit group must appear (e.g. "USD 12.99" vs "$12.99").
  const groups = value.match(/\d+(?:\.\d+)?/g);
  return Boolean(groups?.length && groups.every((group) => source.includes(group)));
}

/** The moments a model may refer to: those it was given, or any in a video it watched. */
function momentsIn({ basis, video, parts, text }: AnalysisInput) {
  if (basis === "video") return (at: number) => !video?.seconds || at < video.seconds;
  if (basis !== "transcript" && basis !== "description") return () => false;
  const given = new Set(parts.map(({ at }) => at));
  for (const [stamp] of (text ?? "").matchAll(/(?:\d{1,2}:)?\d{1,3}:[0-5]\d/g)) {
    given.add(secondsOf(stamp) ?? undefined);
  }
  return (at: number) => given.has(at);
}

/**
 * Turns a model's answer into what's stored: trimmed, limited in length,
 * without control characters, details limited to the chosen type's fields, and
 * hard facts, moments and technologies dropped unless the source has them.
 */
export function finalizeAnalysis(
  raw: RawAnalysis,
  input: AnalysisInput,
  partial = false,
): Analysis {
  const visibleText = raw.visible_text
    ? cleanText(raw.visible_text).trim().slice(0, 20_000) || null
    : null;
  const given = [
    input.title,
    input.author,
    input.description,
    input.text,
    input.topics.join("\n"),
    JSON.stringify(input.knownDetails ?? {}),
    visibleText,
  ]
    .filter(Boolean)
    .join("\n");

  const facts: Record<string, unknown> = {};
  for (const { key, value } of raw.facts) facts[key] ??= cleanText(value);
  const { ingredients, instructions, exercises, steps } = raw;
  const details = normalizeDetails(raw.type, {
    ...facts,
    ingredients: ingredients.map(cleanText),
    instructions: instructions.map(cleanText),
    exercises: exercises.map(cleanText),
    steps: steps.map(cleanText),
  });
  for (const key of VERIFIED_KEYS) {
    const value = details[key];
    if (typeof value === "string" && !appearsIn(value, given)) delete details[key];
  }

  const known = momentsIn(input);
  let last = -1;
  const sections = raw.sections.flatMap((section) => {
    const [title, text] = [line(section.title, 140), line(section.text, 1200)];
    if (!title || !text) return [];
    const at = secondsOf(section.at);
    if (at === null || at <= last || !known(at)) return [{ title, text }];
    last = at;
    return [{ title, text, at }];
  });

  return {
    type: raw.type,
    confidence: Math.min(1, Math.max(0, Number.isFinite(raw.confidence) ? raw.confidence : 0)),
    title: line(raw.title, 200) || null,
    overview: line(raw.overview, SUMMARY_MAX) || null,
    takeaways: lines(raw.takeaways, 8, 400),
    topics: lines(raw.topics, 10, 40),
    suggestedTags: [
      ...new Set(
        lines(raw.tags, 12, 30)
          .map((tag) =>
            tag
              .toLowerCase()
              .replace(/[^\p{L}\p{N} -]/gu, "")
              .replace(/\s+/g, " ")
              .trim(),
          )
          .filter(Boolean),
      ),
    ].slice(0, 6),
    visibleText,
    details,
    notes: {
      // One part alone would only say the overview again.
      sections: sections.length > 1 ? sections.slice(0, 14) : [],
      concepts: raw.concepts
        .map(({ name, meaning }) => ({ name: line(name, 80), meaning: line(meaning, 400) }))
        .filter(({ name, meaning }) => name && meaning)
        .slice(0, 10),
      remember: lines(raw.remember, 6, 320),
      offers: lines(raw.offers, 10, 240),
      builtWith: lines(raw.built_with, 12, 40).filter((name) => appearsIn(name, given)),
    },
    partial,
  };
}
