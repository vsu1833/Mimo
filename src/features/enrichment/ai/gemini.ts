import "server-only";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { pause } from "@/lib/server/open-data";
import { serverEnv } from "@/lib/server-env";
import { describeInput, SYSTEM } from "./prompt";
import {
  AiError,
  AiLimitError,
  UnwatchableError,
  type AiProvider,
  type AnalysisInput,
} from "./provider";
import { analysisSchema, finalizeAnalysis, readAnswer, type RawAnalysis } from "./schema";

/**
 * Google's Gemini: the one service that can watch a public YouTube video, which
 * YouTube gives nobody else the words of, and one that can be used for free.
 *
 * With a free key, Google may keep what it's sent and have people read it. So
 * unless GEMINI_PAID says otherwise it only ever gets what's public: links and
 * what their pages say, never a person's files, text they added themselves, or
 * a page that only opens for whoever has the link.
 */

/**
 * Asked in this order until one answers. Google gives a free key a share of
 * requests a day for each of them, and at busy hours it turns many away, so one
 * alone would often leave a save without notes. The first writes the best ones.
 * The second is a smaller one: a little plainer, but quick and seldom overloaded.
 */
const DEFAULT_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
  "gemini-helium",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
];
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const TEXT_LIMIT = 100_000;
/** For everything about one save. It isn't picked up again before (`STALE_AFTER_MS`). */
const TIME_LIMIT = 4 * 60_000;
/**
 * How long one answer may take. A page takes a model 5 to 20 seconds, an hour of
 * video a good minute. One that's overrun may say so only after a while, or never.
 */
const PATIENCE = { page: 45_000, file: 150_000 };
/** With less time than this left, nothing new is started. */
const WORTH_STARTING = 10_000;
/** How often one model is asked about the same save. */
const TURNS = 2;
/** An overrun model that says so within this time is asked once more. */
const QUICK = 15_000;
/** How long an overrun model is left alone. */
const BREATHER = 5 * 60_000;
/** The longest wait for a model that says when it takes more. */
const LONGEST_WAIT = 65_000;
const DAY = 24 * 60 * 60_000;

interface Answer {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokensDetails?: { modality?: string }[];
    toolUsePromptTokenCount?: number;
  };
}

/** Why a model gave no answer, and what that says about asking again. */
interface Setback {
  error: AiError;
  /** It takes nothing at all for this long, in ms. */
  rest?: number;
  /** It may be asked about this once more. */
  again?: boolean;
  /** The other models would say the same. */
  final?: boolean;
}

/**
 * Models that take nothing at the moment, until when, and why. There's one key
 * for everybody's saves, so what one of them ran into spares the next ones the
 * same wait. It's forgotten when the server or the key changes.
 */
const resting = new Map<string, { until: number; error: AiError }>();
let restingFor = "";

function partsOf({ video, image, pdf }: AnalysisInput, text: string) {
  const parts: Record<string, unknown>[] = [];
  // Short videos are watched from start to end, long ones where it matters.
  if (video) {
    parts.push({
      fileData: { fileUri: video.url, mimeType: "video/mp4" },
      mediaProcessing: "AUTO",
    });
  }
  if (image) parts.push({ inlineData: { mimeType: image.mediaType, data: image.base64 } });
  if (pdf) parts.push({ inlineData: { mimeType: "application/pdf", data: pdf.base64 } });
  parts.push({ text });
  return parts;
}

/** Only finished answers count; the rest are explained in the reader's words. */
export function textOf(answer: Answer) {
  const candidate = answer.candidates?.[0];
  const reason = candidate?.finishReason;
  if (answer.promptFeedback?.blockReason) {
    throw new AiError("The AI service declined to analyze this item.", false);
  }
  if (reason === "STOP") {
    return (candidate?.content?.parts ?? [])
      .map((part) => (part.thought ? "" : (part.text ?? "")))
      .join("");
  }
  if (reason && /SAFETY|RECITATION|BLOCKLIST|PROHIBITED|SPII|LANGUAGE/.test(reason)) {
    throw new AiError("The AI service declined to analyze this item.", false);
  }
  return null;
}

/**
 * Whether a model looked at the video it was given. It decides that for itself,
 * and now and then it only says again what's written about it. Google's count of
 * what it took in tells: a short video as such, a longer one as something it
 * looked up.
 */
function watched({ usageMetadata: took }: Answer) {
  if (!took) return true;
  const kinds = took.promptTokensDetails ?? [];
  return Boolean(took.toolUsePromptTokenCount) || kinds.some(({ modality }) => modality !== "TEXT");
}

/** When Google counts a new day: from midnight in California, and a little later to be sure. */
export function nextDay(now = new Date()) {
  const [hours, minutes, seconds] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Los_Angeles",
    timeStyle: "medium",
  })
    .format(now)
    .split(":")
    .map(Number);
  const passed = hours * 3600 + minutes * 60 + seconds;
  return new Date(now.getTime() + (86_400 - passed + 600) * 1000);
}

/** What Google's refusal means. `body` is what it said. */
function refused(status: number, body: string, video: boolean): Setback {
  if (status === 401 || /API_KEY_INVALID/.test(body) || (status === 403 && !video)) {
    return { error: new AiError("The AI service rejected the API key.", false), final: true };
  }
  // A free key has no share at all of some models. That's said like a limit that has been reached.
  if (status === 404 || (status === 429 && /limit: 0\b/.test(body))) {
    const error = new AiError("The AI service doesn't offer this model with this key.", false);
    return { error, rest: DAY };
  }
  if (status === 429) {
    // A limit says in its name what it counts by. For a day's, the wait it suggests is far too short.
    if (/PerDay/i.test(body)) {
      const until = nextDay();
      const error = new AiLimitError("The AI service takes no more for today.", until);
      return { error, rest: until.getTime() - Date.now() };
    }
    const seconds = Number(/"retryDelay":\s*"([\d.]+)s"/.exec(body)?.[1] ?? 20);
    const rest = Math.ceil(seconds) * 1000 + 500;
    // If a new minute doesn't help, the video alone is more than one allows for.
    const error =
      video && /input_?token/i.test(body)
        ? new UnwatchableError("The AI service couldn't take in this much video at once.")
        : overrun(rest);
    return { error, rest, again: true };
  }
  if (status === 503 || status === 504) return { error: overrun(), rest: BREATHER };
  if (status >= 500) {
    return { error: new AiError(`The AI service had a problem (${status}).`, true) };
  }
  return video
    ? {
        error: new UnwatchableError(
          "The AI service couldn't watch this video. It has to be public.",
        ),
        final: status === 403,
      }
    : { error: new AiError("The AI service couldn't process this item.", false) };
}

const overrun = (rest = BREATHER) =>
  new AiLimitError("The AI service is overloaded.", new Date(Date.now() + rest), true);

/** Which model to ask next, and in how long. Null when it's no use going on. */
function nextTurn(models: string[], asked: Map<string, number>, until: number) {
  const now = Date.now();
  if (until - now < WORTH_STARTING) return null;
  const left = models.filter((model) => (asked.get(model) ?? 0) < TURNS);
  const waits = (model: string) => Math.max(0, (resting.get(model)?.until ?? 0) - now);
  const free = left.find((model) => !waits(model));
  if (free) return { model: free, wait: 0 };
  const [soonest] = left.sort((a, b) => waits(a) - waits(b));
  if (!soonest) return null;
  const wait = waits(soonest);
  if (wait <= LONGEST_WAIT && until - now - wait >= WORTH_STARTING) return { model: soonest, wait };
  // They were all overrun a moment ago. Someone is waiting, so one is asked how things are now.
  const { error } = resting.get(soonest)!;
  return !asked.size && error instanceof AiLimitError && error.overrun
    ? { model: soonest, wait: 0 }
    : null;
}

/** What to say when no model answered: whatever helps the person most. */
function conclusion(models: string[], problems: AiError[]): AiError {
  // What's written about a video can be read right away.
  const unwatchable = problems.find((error) => error instanceof UnwatchableError);
  if (unwatchable) return unwatchable;
  const limits = models.flatMap((model) => {
    const { until = 0, error } = resting.get(model) ?? {};
    return error instanceof AiLimitError && until > Date.now() ? [error] : [];
  });
  const [soonest] = limits.sort((a, b) => a.until.getTime() - b.until.getTime());
  return (
    soonest ??
    problems.at(-1) ??
    models.map((model) => resting.get(model)?.error).find(Boolean) ??
    new AiError("The AI service took too long to answer.", true)
  );
}

/** Makes notes for one save. */
export function createGeminiProvider(): AiProvider {
  const { GEMINI_API_KEY: key = "", GEMINI_MODEL, GEMINI_PAID } = serverEnv();
  const models = GEMINI_MODEL ? [GEMINI_MODEL] : DEFAULT_MODELS;
  if (restingFor !== key) {
    resting.clear();
    restingFor = key;
  }
  const schema: Record<string, unknown> = z.toJSONSchema(analysisSchema);
  // Which version of the rules it's written by isn't part of what it allows.
  delete schema.$schema;
  let until = 0;

  return {
    id: "gemini",
    model: models[0],
    vendor: "google",
    seesOwn: GEMINI_PAID,
    watches: true,
    async analyze(input) {
      const { text, cut } = describeInput(input, TEXT_LIMIT);
      until ||= Date.now() + TIME_LIMIT;
      const patience = input.video || input.image || input.pdf ? PATIENCE.file : PATIENCE.page;
      const body = JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: partsOf(input, text) }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: schema,
          // Going through a video takes some thought, a text that's right there little.
          thinkingConfig: { thinkingLevel: input.video ? "MEDIUM" : "LOW" },
          // What it thinks may count towards this, too.
          maxOutputTokens: 32_000,
        },
        store: false,
      });

      const asked = new Map<string, number>();
      const problems: AiError[] = [];
      let unreachable = 0;
      let incomplete = 0;
      const ask = async (model: string): Promise<RawAnalysis | Setback> => {
        const started = Date.now();
        const signal = AbortSignal.timeout(Math.min(patience, until - started));
        let answer: Answer;
        try {
          const response = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
            method: "POST",
            headers: { "content-type": "application/json", "x-goog-api-key": key },
            body,
            signal,
          });
          const said = await response.text();
          if (!response.ok) {
            // It may quote the key.
            const message = /"message":\s*"([^"]*)"/.exec(said)?.[1].replaceAll(key, "…");
            logger.info("Gemini turned a request away", {
              model,
              status: response.status,
              message,
            });
            const setback = refused(response.status, said, Boolean(input.video));
            // Of several requests at the same moment Google turns away one and takes the
            // others. So once may be chance, and a better model is worth a few seconds.
            if (response.status === 503 && !asked.has(model) && Date.now() - started < QUICK) {
              await pause(2000);
              return { error: setback.error, again: true };
            }
            return setback;
          }
          answer = JSON.parse(said) as Answer;
        } catch {
          if (signal.aborted) return { error: overrun(), rest: BREATHER };
          unreachable += 1;
          if (unreachable === 1) await pause(2000);
          const error = new AiError("The AI service couldn't be reached.", true);
          return { error, again: true, final: unreachable > 1 };
        }
        const text = textOf(answer);
        if (text !== null && input.video && !watched(answer)) {
          logger.info("Gemini wrote about a video without looking at it", { model });
          const error = new AiError("The AI service didn't look at the video.", true);
          return { error, again: true };
        }
        const notes = readAnswer(text ?? "");
        if (notes) return notes;
        // Now and then an answer isn't in the agreed form; asking once more helps.
        incomplete += 1;
        const error = new AiError("The AI service's answer was incomplete.", true);
        return { error, again: true, final: incomplete > 1 };
      };

      for (;;) {
        const turn = nextTurn(models, asked, until);
        if (!turn) throw conclusion(models, problems);
        const { model, wait } = turn;
        if (wait) await pause(wait);
        // What it said before doesn't count anymore.
        resting.delete(model);
        const result = await ask(model);
        if (!("error" in result)) return { ...finalizeAnalysis(result, input, cut), model };
        const { error, rest, again, final } = result;
        if (final) throw error;
        problems.push(error);
        asked.set(model, again ? (asked.get(model) ?? 0) + 1 : TURNS);
        if (rest) resting.set(model, { until: Date.now() + rest, error });
      }
    },
  };
}
