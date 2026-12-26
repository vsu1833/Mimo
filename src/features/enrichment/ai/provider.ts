import "server-only";
import type { ItemType } from "@/features/library/item-types";
import { serverEnv } from "@/lib/server-env";
import type { AiVendor } from "../net/robots";
import type { Basis, Part } from "../notes";
import type { Analysis } from "./schema";

/**
 * Provider-independent AI interface. The pipeline only talks to this; adding
 * another provider means adding one implementation of `analyze`.
 */

export interface AnalysisInput {
  /** The item type as saved; a starting point the model may change. */
  currentType: ItemType;
  /** What the words below are: the article itself, or only what was written about it. */
  basis: Basis;
  url: string | null;
  source: string | null;
  title: string | null;
  author: string | null;
  description: string | null;
  /** The article, post, transcript, README or document. */
  text: string | null;
  /** The page's own chapters or headings. */
  parts: Part[];
  /** What the page itself says it's about. */
  topics: string[];
  /** Structured details the page itself published, if any. */
  knownDetails: Record<string, unknown> | null;
  image: {
    mediaType: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
    base64: string;
  } | null;
  pdf: { base64: string } | null;
  /** A public video the model is to watch itself. */
  video: { url: string; seconds: number | null } | null;
}

export interface AiProvider {
  /** Short provider id stored with results, e.g. "anthropic". */
  id: string;
  model: string;
  /** Whose tools these are, for sites that ask some of them to stay away. */
  vendor: AiVendor;
  /**
   * Whether it may be given what's somebody's own: files, text they paste, and
   * pages that only open for whoever has the link.
   */
  seesOwn: boolean;
  /** Whether it can watch a public YouTube video. */
  watches: boolean;
  analyze(input: AnalysisInput): Promise<Analysis>;
}

/** A provider call failed. `retryable` is false for declined or invalid requests. */
export class AiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/** The service takes no more for now. It may again from `until` on. */
export class AiLimitError extends AiError {
  constructor(
    message: string,
    readonly until: Date,
    /** Too many are asking it at the moment; this key's share of the day isn't used up. */
    readonly overrun = false,
  ) {
    super(message, true);
  }
}

/** It can't watch this video. What's written about the video may still do. */
export class UnwatchableError extends AiError {
  constructor(message: string) {
    super(message, false);
  }
}

/** What the settings say, without starting anything. */
export function aiSetup() {
  const { AI_PROVIDER: choice, ANTHROPIC_API_KEY, GEMINI_API_KEY, GEMINI_PAID } = serverEnv();
  const off = choice === "none" || choice === "off";
  // "anthropic" also works without a key after `ant auth login` (local only).
  const anthropic = !off && (choice === "anthropic" || Boolean(!choice && ANTHROPIC_API_KEY));
  const gemini = !off && Boolean(GEMINI_API_KEY);
  return {
    anthropic,
    gemini,
    /** There's a service to make notes with. */
    on: anthropic || gemini,
    /** It may be given what's somebody's own (see `seesOwn`). */
    seesOwn: anthropic || (gemini && GEMINI_PAID),
  };
}

/**
 * The configured providers; none when AI is turned off or not configured. The
 * app works without: links still get what their page says, files still get
 * their text where it can be read right here.
 */
export async function getAiProviders(): Promise<AiProvider[]> {
  const { anthropic, gemini } = aiSetup();
  const providers: AiProvider[] = [];
  if (anthropic) {
    const { createAnthropicProvider } = await import("./anthropic");
    providers.push(createAnthropicProvider());
  }
  if (gemini) {
    const { createGeminiProvider } = await import("./gemini");
    providers.push(createGeminiProvider());
  }
  return providers;
}

/**
 * Who makes notes about a link, and from what:
 *   own    text the person added themselves (a transcript, a caption);
 *   video  the video itself;
 *   page   what could be read at its address.
 */
export function chooseProvider(
  providers: AiProvider[],
  link: { ownText: boolean; video: boolean; unlisted: boolean | null; optOut: AiVendor[] },
): { provider: AiProvider | null; uses: "own" | "video" | "page" } {
  const trusted = providers.filter((one) => one.seesOwn);
  if (link.ownText && trusted.length) return { provider: trusted[0], uses: "own" };
  // A page that only opens for whoever has the link is no more public than a
  // file, and one that doesn't say so may be just that.
  const allowed = link.unlisted === false ? providers : trusted;
  // Only public videos can be watched.
  const watcher = link.video && !link.unlisted ? allowed.find((one) => one.watches) : undefined;
  if (watcher) return { provider: watcher, uses: "video" };
  return {
    provider: allowed.find((one) => !link.optOut.includes(one.vendor)) ?? null,
    uses: "page",
  };
}
