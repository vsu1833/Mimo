import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { serverEnv } from "@/lib/server-env";
import { describeInput, SYSTEM } from "./prompt";
import { AiError, type AiProvider, type AnalysisInput } from "./provider";
import { analysisSchema, finalizeAnalysis, readAnswer } from "./schema";

/**
 * Claude via the official SDK, which signs in with ANTHROPIC_API_KEY or, on
 * one's own computer, with `ant auth login`. Neither reaches the browser. The
 * model is configurable with AI_MODEL.
 */

const DEFAULT_MODEL = "claude-opus-5-6";
/** Models that support server-side refusal fallbacks. */
const FALLBACK_MODELS = new Set([
  "claude-opus-5-6",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-6",
  "claude-sonnet-5-5",
  "claude-fable-5-2",
  "claude-fable-5-1",
]);
/** Text sent for analysis; what's longer is cut, and both the model and the reader are told. */
const TEXT_LIMIT = 100_000;
/** For all attempts together. An item isn't picked up again before (`STALE_AFTER_MS`). */
const TIME_LIMIT = 4 * 60_000;

function contentOf(input: AnalysisInput, text: string): Anthropic.Beta.BetaContentBlockParam[] {
  const blocks: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (input.pdf) {
    blocks.push({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: input.pdf.base64 },
    });
  }
  if (input.image) {
    blocks.push({
      type: "image",
      source: { type: "base64", media_type: input.image.mediaType, data: input.image.base64 },
    });
  }
  blocks.push({ type: "text", text });
  return blocks;
}

/** What went wrong, for whoever is looking at the save. */
function explained(error: unknown) {
  if (error instanceof Anthropic.CredentialsError) {
    return new AiError("The AI service isn't signed in here.", false);
  }
  if (
    error instanceof Anthropic.PaymentRequiredError ||
    (error instanceof Anthropic.APIError && /credit balance/i.test(error.message))
  ) {
    return new AiError("The AI service's account has run out of credit.", false);
  }
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  ) {
    return new AiError("The AI service rejected the API key.", false);
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new AiError("The AI service couldn't process this item.", false);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AiError("The AI service is busy. Try again in a moment.", true);
  }
  if (error instanceof Anthropic.APIUserAbortError) {
    return new AiError("The AI service took too long to answer.", true);
  }
  if (error instanceof Anthropic.APIError) {
    return new AiError(`The AI service had a problem (${error.status ?? "network"}).`, true);
  }
  return new AiError("The AI service couldn't be reached.", true);
}

export function createAnthropicProvider(): AiProvider {
  const model = serverEnv().AI_MODEL ?? DEFAULT_MODEL;
  const client = new Anthropic({ maxRetries: 2 });
  const { type, schema } = betaZodOutputFormat(analysisSchema);

  return {
    id: "anthropic",
    model,
    vendor: "anthropic",
    seesOwn: true,
    watches: false,
    async analyze(input) {
      const { text, cut } = describeInput(input, TEXT_LIMIT);
      const signal = AbortSignal.timeout(TIME_LIMIT);
      const ask = () =>
        client.beta.messages
          .stream(
            {
              model,
              max_tokens: 16_000,
              system: SYSTEM,
              output_config: { effort: "medium", format: { type, schema } },
              messages: [{ role: "user", content: contentOf(input, text) }],
              ...(FALLBACK_MODELS.has(model)
                ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
                : {}),
            },
            { signal },
          )
          .finalMessage();

      // Now and then an answer isn't in the agreed form; asking once more helps.
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        let response;
        try {
          response = await ask();
        } catch (error) {
          throw explained(error);
        }
        if (response.stop_reason === "refusal") {
          throw new AiError("The AI service declined to analyze this item.", false);
        }
        if (response.stop_reason === "max_tokens") break;
        // Only a finished answer counts, whatever else it may have stopped for.
        if (response.stop_reason === "end_turn") {
          const answer = readAnswer(
            response.content.map((block) => (block.type === "text" ? block.text : "")).join(""),
          );
          if (answer) return finalizeAnalysis(answer, input, cut);
        }
      }
      throw new AiError("The AI service's answer was incomplete.", true);
    },
  };
}
