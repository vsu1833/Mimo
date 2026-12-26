import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./server-env";

describe("parseServerEnv", () => {
  it("treats everything as optional", () => {
    expect(parseServerEnv({})).toEqual({
      AI_PROVIDER: undefined,
      AI_MODEL: undefined,
      ANTHROPIC_API_KEY: undefined,
      GEMINI_API_KEY: undefined,
      GEMINI_MODEL: undefined,
      GEMINI_PAID: false,
      YOUTUBE_API_KEY: undefined,
    });
  });

  it("accepts known providers and model ids", () => {
    expect(
      parseServerEnv({ AI_PROVIDER: "anthropic", AI_MODEL: "claude-haiku-5-5" }),
    ).toMatchObject({
      AI_PROVIDER: "anthropic",
      AI_MODEL: "claude-haiku-5-5",
    });
    expect(parseServerEnv({ AI_PROVIDER: "", AI_MODEL: "" })).toMatchObject({
      AI_PROVIDER: undefined,
      AI_MODEL: undefined,
    });
  });

  it("rejects unknown providers and malformed model ids", () => {
    expect(() => parseServerEnv({ AI_PROVIDER: "openai" })).toThrow(/AI_PROVIDER/);
    expect(() => parseServerEnv({ AI_MODEL: "Claude Opus!" })).toThrow(/AI_MODEL/);
  });
});
