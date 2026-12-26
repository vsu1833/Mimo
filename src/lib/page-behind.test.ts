import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { pageBehind } from "./page-behind";

const link = (href: string, { target = "", download = false } = {}) =>
  ({ href, target, hasAttribute: (name: string) => name === "download" && download }) as never;

beforeAll(() => vi.stubGlobal("location", new URL("http://localhost:3001/saved?tag=1")));
afterAll(() => vi.unstubAllGlobals());

describe("the page behind a link", () => {
  it("is the app's own page, with what's asked of it", () => {
    const url = pageBehind(link("http://localhost:3001/library/movies?sort=title#top"));
    expect(url && url.pathname + url.search).toBe("/library/movies?sort=title");
  });

  it("isn't anything that doesn't open a page here", () => {
    for (const other of [
      null,
      link("https://example.com/library"),
      link("http://localhost:3001/library", { target: "_blank" }),
      link("http://localhost:3001/file.pdf", { download: true }),
      link("http://localhost:3001/api/library/assets/1"),
      link("mailto:someone@example.com"),
    ]) {
      expect(pageBehind(other)).toBeNull();
    }
  });
});
