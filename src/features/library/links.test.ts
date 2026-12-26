import { describe, expect, it } from "vitest";
import { canonicalizeUrl, describeLink, humanizeSlug, parseLink } from "./links";

describe("parseLink", () => {
  it("accepts http and https links", () => {
    expect(parseLink(" https://example.com/a?b=1 ")).toEqual({
      ok: true,
      url: "https://example.com/a?b=1",
    });
    expect(parseLink("http://example.com").ok).toBe(true);
  });

  it("adds https:// to bare domains, including host:port", () => {
    expect(parseLink("example.com/page")).toEqual({ ok: true, url: "https://example.com/page" });
    expect(parseLink("example.com:8080/x")).toEqual({
      ok: true,
      url: "https://example.com:8080/x",
    });
    expect(parseLink("www.youtube.com/watch?v=abc").ok).toBe(true);
  });

  it.each([
    ["", "Paste a link"],
    ["javascript:alert(1)", "Only web links"],
    ["data:text/html,<b>x</b>", "Only web links"],
    ["file:///etc/passwd", "Only web links"],
    ["ftp://example.com/file", "Only web links"],
    ["mailto:someone@example.com", "Only web links"],
    ["https://user:pass@example.com", "username or password"],
    ["https://localhost:3000", "website address"],
    ["hello world", "spaces"],
    ["not a link", "spaces"],
    ["https://", "valid link"],
    [`https://example.com/${"a".repeat(2100)}`, "too long"],
  ])("rejects %j", (input, message) => {
    const result = parseLink(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(message);
  });

  it("accepts IP addresses", () => {
    expect(parseLink("http://192.168.1.10/a").ok).toBe(true);
  });
});

describe("canonicalizeUrl", () => {
  it("removes tracking parameters, fragments and trailing slashes", () => {
    expect(
      canonicalizeUrl("https://Example.com/post/?utm_source=x&utm_medium=y&id=4&fbclid=abc#top"),
    ).toBe("https://example.com/post?id=4");
  });

  it("keeps meaningful parameters", () => {
    expect(canonicalizeUrl("https://shop.example.com/item?color=red&size=m")).toBe(
      "https://shop.example.com/item?color=red&size=m",
    );
  });

  it("normalizes YouTube links but keeps the start time", () => {
    expect(canonicalizeUrl("https://youtu.be/dQw4w9WgXcQ?si=share123&t=42")).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42",
    );
    expect(canonicalizeUrl("https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=share")).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
  });

  it("treats platform aliases as the same link", () => {
    expect(canonicalizeUrl("https://twitter.com/user/status/1?s=20&t=abc")).toBe(
      "https://x.com/user/status/1",
    );
    expect(canonicalizeUrl("https://instagram.com/reel/Cabc/?igsh=xyz")).toBe(
      "https://www.instagram.com/reel/Cabc",
    );
    expect(canonicalizeUrl("https://old.reddit.com/r/cooking/comments/1/bread/")).toBe(
      "https://www.reddit.com/r/cooking/comments/1/bread",
    );
    expect(canonicalizeUrl("https://threads.net/@me/post/1")).toBe(
      "https://www.threads.net/@me/post/1",
    );
  });

  it("leaves the root path alone", () => {
    expect(canonicalizeUrl("https://example.com/")).toBe("https://example.com/");
  });
});

describe("describeLink", () => {
  const describe_ = (url: string) => describeLink(canonicalizeUrl(url));

  it("recognizes YouTube as a video", () => {
    expect(describe_("https://youtu.be/abc")).toMatchObject({
      source: "YouTube",
      platform: "youtube",
      suggestedType: "video",
    });
    expect(describe_("https://www.youtube.com/shorts/abc").suggestedTitle).toBe("YouTube Short");
  });

  it("recognizes Instagram posts and Reels as social posts", () => {
    expect(describe_("https://www.instagram.com/reel/abc/")).toMatchObject({
      platform: "instagram",
      suggestedType: "social_post",
      suggestedTitle: "Instagram Reel",
    });
    expect(describe_("https://www.instagram.com/p/abc/").suggestedTitle).toBe("Instagram post");
  });

  it("recognizes the other supported platforms", () => {
    expect(describe_("https://www.tiktok.com/@chef/video/1")).toMatchObject({
      platform: "tiktok",
      suggestedType: "video",
      suggestedTitle: "TikTok video by @chef",
    });
    expect(
      describe_("https://www.reddit.com/r/Breadit/comments/1/my_first_sourdough/"),
    ).toMatchObject({
      platform: "reddit",
      suggestedType: "social_post",
      suggestedTitle: "My first sourdough",
    });
    expect(describe_("https://www.reddit.com/r/Goa/").suggestedTitle).toBe("r/Goa on Reddit");
    expect(describe_("https://x.com/nasa/status/1")).toMatchObject({
      platform: "x",
      suggestedTitle: "Post by @nasa on X",
    });
    expect(describe_("https://www.pinterest.com/pin/1/").platform).toBe("pinterest");
    expect(describe_("https://www.facebook.com/page/videos/1").suggestedType).toBe("video");
    expect(describe_("https://www.facebook.com/page/posts/1").suggestedType).toBe("social_post");
    expect(describe_("https://www.threads.net/@me/post/1").platform).toBe("threads");
  });

  it("treats other links as articles, websites, PDFs or images", () => {
    expect(describe_("https://blog.example.com/2026/how-to-bake_bread.html")).toMatchObject({
      source: "blog.example.com",
      platform: null,
      suggestedType: "article",
      suggestedTitle: "How to bake bread",
    });
    expect(describe_("https://www.example.com/")).toMatchObject({
      suggestedType: "website",
      suggestedTitle: "example.com",
    });
    expect(describe_("https://example.com/files/menu.pdf").suggestedType).toBe("pdf");
    expect(describe_("https://example.com/photo.JPG").suggestedType).toBe("image");
  });
});

describe("humanizeSlug", () => {
  it("turns slugs into readable titles", () => {
    expect(humanizeSlug("the-best_pasta-recipe")).toBe("The best pasta recipe");
  });
});
