import { describe, expect, it } from "vitest";
import { getSupabaseConfig, parseEnv } from "./env";

describe("parseEnv", () => {
  it("applies defaults when optional values are missing", () => {
    expect(parseEnv({})).toEqual({
      NODE_ENV: "development",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: false,
    });
  });

  it("accepts valid values", () => {
    const env = parseEnv({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "https://example.com" });
    expect(env.NEXT_PUBLIC_APP_URL).toBe("https://example.com");
  });

  it("throws a readable error for invalid values", () => {
    expect(() => parseEnv({ NEXT_PUBLIC_APP_URL: "not-a-url" })).toThrow(
      /Invalid environment variables:\n {2}- NEXT_PUBLIC_APP_URL/,
    );
  });

  it("parses the Google sign-in flag", () => {
    expect(
      parseEnv({ NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: "true" }).NEXT_PUBLIC_AUTH_GOOGLE_ENABLED,
    ).toBe(true);
    expect(() => parseEnv({ NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: "yes" })).toThrow();
  });
});

describe("getSupabaseConfig", () => {
  it("explains what to set when Supabase is missing", () => {
    expect(() => getSupabaseConfig(parseEnv({}))).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("returns the URL without a trailing slash", () => {
    const config = getSupabaseConfig(
      parseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co/",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_0123456789abcdef",
      }),
    );
    expect(config).toEqual({
      url: "https://abc.supabase.co",
      publishableKey: "sb_publishable_0123456789abcdef",
    });
  });
});
