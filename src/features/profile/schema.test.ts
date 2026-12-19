import { describe, expect, it } from "vitest";
import { fieldErrorsFrom } from "@/features/auth/schemas";
import { isOwnImagePath, normalizeUrl, profileUpdateSchema, usernameSchema } from "./schema";

const valid = {
  username: "ava_moreno",
  displayName: "Ava Moreno",
  bio: "",
  location: "",
  website: "",
  socialLinks: [],
  interests: [],
};

describe("usernameSchema", () => {
  it("normalizes case, whitespace and a leading @", () => {
    expect(usernameSchema.parse("  @Ava_Moreno ")).toBe("ava_moreno");
  });

  it.each([
    ["ab", "Use at least 3 characters."],
    ["a".repeat(31), "Use at most 30 characters."],
    ["ava.moreno", "Use only letters, numbers and underscores."],
    ["ava moreno", "Use only letters, numbers and underscores."],
    ["admin", "That username is reserved."],
    ["Settings", "That username is reserved."],
    ["user_0123456789", "Choose a username of your own."],
  ])("rejects %s", (value, message) => {
    const result = usernameSchema.safeParse(value);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});

describe("profileUpdateSchema", () => {
  it("turns empty optional fields into null and tidies text", () => {
    const result = profileUpdateSchema.parse({
      ...valid,
      displayName: "  Ava   Moreno ",
      bio: "Line one\r\n\n\n\nLine two  ",
    });
    expect(result.displayName).toBe("Ava Moreno");
    expect(result.bio).toBe("Line one\n\nLine two");
    expect(result.location).toBeNull();
    expect(result.website).toBeNull();
  });

  it("adds https:// to bare domains and dedupes links", () => {
    const result = profileUpdateSchema.parse({
      ...valid,
      website: "example.com",
      socialLinks: ["instagram.com/ava", "", "https://instagram.com/ava"],
    });
    expect(result.website).toBe("https://example.com");
    expect(result.socialLinks).toEqual(["https://instagram.com/ava"]);
  });

  it("rejects non-web links and unknown interests", () => {
    const result = profileUpdateSchema.safeParse({
      ...valid,
      website: "javascript:alert(1)",
      socialLinks: ["ftp://files.example.com"],
      interests: ["food", "skydiving"],
    });
    expect(result.success).toBe(false);
    const errors = result.error ? fieldErrorsFrom(result.error) : {};
    expect(errors.website).toBeDefined();
    expect(errors["socialLinks.0"]).toBeDefined();
    expect(errors["interests.1"]).toBeDefined();
  });

  it("limits bio length", () => {
    const result = profileUpdateSchema.safeParse({ ...valid, bio: "x".repeat(281) });
    expect(result.success).toBe(false);
  });
});

describe("normalizeUrl", () => {
  it("keeps explicit schemes so they can be validated", () => {
    expect(normalizeUrl("javascript:alert(1)")).toBe("javascript:alert(1)");
    expect(normalizeUrl(" letterboxd.com/ava ")).toBe("https://letterboxd.com/ava");
  });
});

describe("isOwnImagePath", () => {
  const id = "4f8b6a3e-2c1d-4e5f-9a7b-1c2d3e4f5a6b";

  it("accepts the user's own generated paths", () => {
    expect(isOwnImagePath(`${id}/avatar-1766150000000.webp`, id, "avatar")).toBe(true);
  });

  it("rejects other users' folders, other kinds and path tricks", () => {
    const other = "00000000-0000-4000-8000-000000000000";
    expect(isOwnImagePath(`${other}/avatar-1766150000000.webp`, id, "avatar")).toBe(false);
    expect(isOwnImagePath(`${id}/cover-1766150000000.webp`, id, "avatar")).toBe(false);
    expect(isOwnImagePath(`${id}/../${other}/avatar-1766150000000.webp`, id, "avatar")).toBe(false);
    expect(isOwnImagePath(`${id}/avatar-1766150000000.svg`, id, "avatar")).toBe(false);
  });
});
