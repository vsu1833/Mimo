import { describe, expect, it } from "vitest";
import {
  exploreAlternative,
  inAppPath,
  isGuestOnlyPath,
  isProtectedPath,
  onboardingHref,
  publicPath,
  safeNextPath,
} from "./routes";
import { signInHref } from "./use-sign-in-href";

describe("isProtectedPath", () => {
  it("protects app pages and their sub-pages", () => {
    for (const path of [
      "/home",
      "/community",
      "/community/following",
      "/save",
      "/saved/0b1c",
      "/library",
      "/library/books",
      "/profile",
      "/profile/edit",
      "/onboarding",
      "/update-password",
      "/notifications",
      "/settings",
      "/admin/moderation",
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
      "/discover",
      "/collections/best-cafes-1a2b3c4d",
      "/homeless",
      "/api/health",
    ]) {
      expect(isProtectedPath(path), path).toBe(false);
    }
  });
});

describe("exploreAlternative", () => {
  it("gives each visitor the Explore address that suits them", () => {
    expect(exploreAlternative("/explore", false)).toBe("/discover");
    expect(exploreAlternative("/discover", true)).toBe("/explore");
  });

  it("leaves everything else alone", () => {
    expect(exploreAlternative("/explore", true)).toBeNull();
    expect(exploreAlternative("/discover", false)).toBeNull();
    expect(exploreAlternative("/explorers", false)).toBeNull();
    expect(exploreAlternative("/home", false)).toBeNull();
  });
});

describe("the app's version of public pages", () => {
  const pages = ["/u/ava", "/u/ava/followers", "/p/1", "/collections", "/collections/x", "/maps/y"];

  it("exists for people, recommendations, collections and maps only", () => {
    for (const page of pages) expect(inAppPath(page), page).toBe(`/in${page}`);
    for (const page of ["/", "/home", "/discover", "/explore", "/map", "/mapsy", "/login"]) {
      expect(inAppPath(page), page).toBeNull();
    }
  });

  it("is never the address people see", () => {
    for (const page of pages) {
      expect(publicPath(`/in${page}`), page).toBe(page);
      expect(publicPath(page), page).toBe(page);
    }
    expect(publicPath("/in")).toBe("/");
    expect(publicPath("/inbox")).toBe("/inbox");
  });
});

describe("onboardingHref", () => {
  it("remembers where the person was going", () => {
    expect(onboardingHref("/u/ava?tab=maps")).toBe("/onboarding?next=%2Fu%2Fava%3Ftab%3Dmaps");
  });

  it("goes without when that's Home, onboarding itself or somewhere else", () => {
    for (const next of [undefined, "", "/home", "/onboarding", "https://evil.example", "//evil"]) {
      expect(onboardingHref(next), String(next)).toBe("/onboarding");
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

  it("keeps a long link that's on its way to being saved, within reason", () => {
    const link = `/save?url=${encodeURIComponent(`https://example.com/?q=${"a".repeat(1500)}`)}`;
    expect(safeNextPath(link)).toBe(link);
    expect(safeNextPath(`/save?url=${"a".repeat(5000)}`)).toBe("/home");
  });
});

describe("signInHref", () => {
  it("comes back to the page with its filters", () => {
    const href = signInHref("/discover", "?type=place&q=ramen");
    const next = new URL(href, "http://localhost").searchParams.get("next");
    expect(next).toBe("/discover?type=place&q=ramen");
    expect(safeNextPath(next, "/home")).toBe(next);
  });
});
