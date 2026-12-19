import { describe, expect, it } from "vitest";
import { isGuestOnlyPath, isProtectedPath, safeNextPath } from "./routes";

describe("isProtectedPath", () => {
  it("protects app pages and their sub-pages", () => {
    for (const path of [
      "/home",
      "/library",
      "/library/books",
      "/profile",
      "/profile/edit",
      "/onboarding",
      "/update-password",
    ]) {
      expect(isProtectedPath(path), path).toBe(true);
    }
  });

  it("leaves public pages open", () => {
    for (const path of [
      "/",
      "/login",
      "/signup",
      "/forgot-password",
      "/auth/confirm",
      "/u/ava",
      "/homeless",
      "/api/health",
    ]) {
      expect(isProtectedPath(path), path).toBe(false);
    }
  });
});

describe("isGuestOnlyPath", () => {
  it("matches the sign-in pages only", () => {
    expect(isGuestOnlyPath("/login")).toBe(true);
    expect(isGuestOnlyPath("/signup")).toBe(true);
    expect(isGuestOnlyPath("/forgot-password")).toBe(true);
    expect(isGuestOnlyPath("/update-password")).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps same-site paths with their query", () => {
    expect(safeNextPath("/library/books?q=salt")).toBe("/library/books?q=salt");
    expect(safeNextPath("/profile/edit")).toBe("/profile/edit");
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "evil.example",
    "/%0d%0aSet-Cookie:x",
    "/login",
    "",
    null,
    undefined,
    42,
  ])("falls back for %s", (value) => {
    const result = safeNextPath(value);
    expect(["/home", "/%0d%0aSet-Cookie:x"]).toContain(result);
    expect(result.startsWith("//")).toBe(false);
  });

  it("uses the provided fallback", () => {
    expect(safeNextPath("//evil.example", "")).toBe("");
  });
});
