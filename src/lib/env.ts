import { z } from "zod";

/**
 * Single source of truth for environment variables.
 *
 * - Add every new variable here so a missing or malformed value fails fast at
 *   startup (see `src/instrumentation.ts`) instead of deep inside a request.
 * - `NEXT_PUBLIC_*` values are inlined into the browser bundle at build time and
 *   must be read with a literal `process.env.NAME` expression below.
 * - Only public values live here. The Supabase publishable key is designed to be
 *   public: Row Level Security in the database decides what it can reach.
 *   Server-only secrets (if a later stage needs any) belong in a separate module
 *   guarded with `import "server-only"`.
 */
const booleanFlag = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((value) => value === "true" || value === "1");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20).optional(),
  /** Show "Continue with Google" once the provider is configured in Supabase. */
  NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: booleanFlag,
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  return result.data;
}

export const env = parseEnv({
  NODE_ENV: process.env.NODE_ENV,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED,
});

/**
 * Supabase connection settings. Kept optional in the schema so tooling (tests,
 * builds of static pages) works without them, but every code path that talks
 * to Supabase goes through here and fails with an actionable message.
 */
export function getSupabaseConfig(source: Env = env) {
  const url = source.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = source.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and " +
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local (see .env.example and README).",
    );
  }
  return { url: url.replace(/\/+$/, ""), publishableKey };
}
