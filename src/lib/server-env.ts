import "server-only";
import { z } from "zod";

/**
 * Server-only settings (never `NEXT_PUBLIC_`, never sent to the browser).
 * All optional: without them, automatic details still work for links (page
 * data, oEmbed) and PDFs (local text extraction); AI analysis and YouTube
 * Data API details are simply skipped.
 */
const serverEnvSchema = z.object({
  /**
   * "anthropic" to use Claude; "gemini" for Gemini only; "none"/"off" to disable
   * AI. Empty = whichever has a key. With both, Gemini watches YouTube videos
   * and Claude does the rest.
   */
  AI_PROVIDER: z
    .enum(["anthropic", "gemini", "none", "off", ""])
    .optional()
    .transform((value) => value || undefined),
  /** Claude model id, e.g. claude-opus-5-6 (default) or claude-haiku-5-5 (lower cost). */
  AI_MODEL: z
    .string()
    .regex(/^[a-z0-9][a-z0-9.-]{2,80}$/, "must be a model id such as claude-opus-5-6")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  ANTHROPIC_API_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  GEMINI_API_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  /** The only model to ask. Empty = `DEFAULT_MODELS` in `ai/gemini.ts`, one after the other. */
  GEMINI_MODEL: z
    .string()
    .regex(/^[a-z0-9][a-z0-9.-]{2,80}$/, "must be a model id such as gemini-4-hydrogen")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  /** The key is a paid one: Google doesn't use what it's sent, so it may see what's people's own. */
  GEMINI_PAID: z
    .enum(["true", "false", ""])
    .optional()
    .transform((value) => value === "true"),
  YOUTUBE_API_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid server environment variables:\n${issues}`);
  }
  return result.data;
}

export function serverEnv(): ServerEnv {
  return parseServerEnv({
    AI_PROVIDER: process.env.AI_PROVIDER?.trim().toLowerCase(),
    AI_MODEL: process.env.AI_MODEL?.trim(),
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL?.trim(),
    GEMINI_PAID: process.env.GEMINI_PAID?.trim().toLowerCase(),
    YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY,
  });
}
