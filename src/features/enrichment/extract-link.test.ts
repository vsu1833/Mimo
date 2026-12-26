import { beforeEach, describe, expect, it, vi } from "vitest";
import { beginningOf, extractLink, parseStartTime, splitSiteFromTitle } from "./extract-link";
import { FetchError, safeFetch } from "./net/safe-fetch";

vi.mock("./net/safe-fetch", async (original) => {
  const real = await original<typeof import("./net/safe-fetch")>();
  const safeFetch = vi.fn();
  return {
    ...real,
    safeFetch,
    safeFetchJson: async (url: string) => JSON.parse(String((await safeFetch(url)).body)),
  };
});

describe("splitSiteFromTitle", () => {
  it("removes the site name from page titles", () => {
    expect(
      splitSiteFromTitle(
        "Lemon tart - Wikipedia",
        "https://en.wikipedia.org/wiki/Lemon_tart",
        null,
      ),
    ).toEqual({ title: "Lemon tart", siteName: "Wikipedia" });
    expect(
      splitSiteFromTitle("Lemon Bars | Love and Lemons", "https://www.loveandlemons.com/x/", null),
    ).toEqual({ title: "Lemon Bars", siteName: "Love and Lemons" });
    expect(
      splitSiteFromTitle("How to Knit — The Craft Blog", "https://knit.example/", "The Craft Blog"),
    ).toEqual({ title: "How to Knit", siteName: "The Craft Blog" });
    expect(
      splitSiteFromTitle("Caching - HTTP | MDN", "https://docs.example/", "MDN Web Docs"),
    ).toEqual({ title: "Caching - HTTP", siteName: "MDN" });
  });

  it("leaves titles alone when the last part isn't the site", () => {
    const title = "Spider-Man: No Way Home - Official Trailer";
    expect(splitSiteFromTitle(title, "https://movies.example/x", null).title).toBe(title);
    expect(
      splitSiteFromTitle("Paris - London by train", "https://trains.example/", null).title,
    ).toBe("Paris - London by train");
  });
});

describe("beginningOf", () => {
  it("is the first real paragraph, ended at a sentence", () => {
    const first = "Sourdough is bread that rises with wild yeast. It takes a day or two to make.";
    const text = `Media: bread\n\nJump to content\n\n${first} It keeps well.\n\nMore below.`;
    expect(beginningOf(text)).toBe(`${first} It keeps well.`);
    expect(beginningOf(text, 90)).toBe(first);
    expect(beginningOf("Short.\n\nWords")).toBeNull();
  });
});

describe("parseStartTime", () => {
  it("reads YouTube-style start times", () => {
    expect(parseStartTime("90")).toBe(90);
    expect(parseStartTime("1m30s")).toBe(90);
    expect(parseStartTime("1h2m3s")).toBe(3723);
    expect(parseStartTime(null)).toBeNull();
    expect(parseStartTime("abc")).toBeNull();
  });
});

describe("reading a link", () => {
  const web = vi.mocked(safeFetch);
  /** What each address answers with; anything else can't be reached. */
  const answering = (
    pages: Record<string, string | FetchError>,
    headers: Record<string, string> = {},
  ) =>
    web.mockImplementation(async (url) => {
      const page = pages[url] ?? new FetchError("getaddrinfo ENOTFOUND", "network");
      if (page instanceof FetchError) throw page;
      return {
        url,
        status: 200,
        contentType: "text/html; charset=utf-8",
        headers,
        body: Buffer.from(page),
        truncated: false,
      };
    });
  beforeEach(() => void web.mockReset());

  it("says a site can't be reached rather than that it's forbidden, and may be tried again", async () => {
    answering({});
    expect(await extractLink("https://gone.example/page")).toMatchObject({
      found: false,
      retryable: true,
      notes: ["The page couldn't be reached."],
    });
    // It's back: the failure wasn't remembered.
    answering({
      "https://gone.example/robots.txt": new FetchError("HTTP 404", "http", 404),
      "https://gone.example/page": "<title>Back again</title>",
    });
    expect(await extractLink("https://gone.example/page")).toMatchObject({
      found: true,
      title: "Back again",
    });
  });

  it("names the reason for a name that leads into a private network", async () => {
    answering({ "http://inside.example/robots.txt": new FetchError("Blocked", "blocked") });
    expect(await extractLink("http://inside.example/")).toMatchObject({
      retryable: false,
      notes: ["This link points to a private or local address, so it wasn't opened."],
    });
  });

  it("reads a project on GitHub from GitHub itself", async () => {
    answering({
      "https://api.github.com/repos/ana/slate": JSON.stringify({
        name: "Slate",
        owner: { login: "Ana" },
        description: "Writing editors, made simple.",
        homepage: "https://slate.example",
        language: "TypeScript",
        license: { spdx_id: "MIT" },
        topics: ["editor", "react"],
        pushed_at: "2026-12-01T10:00:00Z",
      }),
      "https://api.github.com/repos/ana/slate/readme":
        "# Slate\n\nA framework for editors that behave the way people expect them to, on any device.\n\n## Features\n\n- Fast\n- Works offline\n\n## Install\n\nnpm i slate",
      "https://github.com/robots.txt": "User-agent: ClaudeBot\nDisallow: /",
    });
    expect(await extractLink("https://github.com/ana/slate")).toMatchObject({
      found: true,
      title: "Ana/Slate",
      author: "Ana",
      description: "Writing editors, made simple.",
      typeHint: "website",
      textKind: "readme",
      topics: ["editor", "react"],
      page: {
        parts: [{ title: "Features" }, { title: "Install" }],
        features: ["Fast", "Works offline"],
      },
      repository: { language: "TypeScript", license: "MIT", homepage: "https://slate.example" },
      aiOptOut: ["anthropic"],
    });
  });

  it("looks at a project's page when GitHub has been asked too often", async () => {
    answering({
      "https://api.github.com/repos/ana/slate": new FetchError("HTTP 403", "http", 403),
      "https://github.com/robots.txt": "",
      "https://github.com/ana/slate":
        "<title>GitHub - ana/slate: Writing editors</title><meta property='og:description' content='Writing editors, made simple.'>",
    });
    expect(await extractLink("https://github.com/ana/slate")).toMatchObject({
      found: true,
      title: "ana/slate",
      description: "Writing editors, made simple.",
      repository: null,
    });
  });

  it("knows a video's length, chapters and topics from its page", async () => {
    const player = {
      videoDetails: {
        videoId: "aircAruvnKk",
        lengthSeconds: "1120",
        keywords: ["maths", "Maths", "neural network"],
        shortDescription: `What are the neurons, why are there layers, and what is the maths underlying it?\n\n0:00 Introduction\n1:07 What are neurons?\n3:29 Layers\n${"More to read. ".repeat(20)}`,
      },
    };
    answering({
      [`https://www.youtube.com/oembed?url=${encodeURIComponent("https://www.youtube.com/watch?v=aircAruvnKk")}&format=json`]:
        JSON.stringify({ title: "Neural networks", author_name: "3Blue1Brown" }),
      "https://www.youtube.com/robots.txt": "User-agent: *\nDisallow: /api/",
      "https://www.youtube.com/watch?v=aircAruvnKk": `<script>var ytInitialPlayerResponse = ${JSON.stringify(player)};</script><p>${"Comments and other videos. ".repeat(30)}</p>`,
    });
    expect(await extractLink("https://www.youtube.com/watch?v=aircAruvnKk")).toMatchObject({
      title: "Neural networks",
      description:
        "What are the neurons, why are there layers, and what is the maths underlying it?",
      seconds: 1120,
      topics: ["maths", "neural network"],
      textKind: "description",
      page: {
        parts: [
          { title: "Introduction", at: 0 },
          { title: "What are neurons?", at: 67 },
          { title: "Layers", at: 209 },
        ],
      },
      structured: { details: { creator: "3Blue1Brown", duration: "19 min" } },
      transcript: { status: "unavailable" },
      unlisted: false,
    });
  });

  it("doesn't take a video for public as long as its page can't be read", async () => {
    const address = "https://www.youtube.com/watch?v=aircAruvnKk";
    const rest = {
      [`https://www.youtube.com/oembed?url=${encodeURIComponent(address)}&format=json`]:
        JSON.stringify({ title: "Neural networks", author_name: "3Blue1Brown" }),
      "https://www.youtube.com/robots.txt": "",
    };
    answering({ ...rest, [address]: new FetchError("Timed out", "timeout") });
    expect(await extractLink(address)).toMatchObject({
      found: true,
      title: "Neural networks",
      unlisted: null,
      // So it isn't remembered, and the next one to ask may have more luck.
      retryable: true,
    });
    // It opened, but says nothing about the video.
    answering({ ...rest, [address]: "<title>Before you continue to YouTube</title>" });
    expect(await extractLink(address)).toMatchObject({ found: true, unlisted: null });
  });

  it("tells a paper from an article: the page is about it, the PDF is it", async () => {
    answering({
      "https://arxiv.org/robots.txt": "",
      "https://arxiv.org/abs/1706.03762": `<meta name="citation_title" content="Attention Is All You Need">
        ${["Vaswani, Ashish", "Shazeer, Noam", "Parmar, Niki", "Uszkoreit, Jakob"].map((name) => `<meta name="citation_author" content="${name}">`).join("")}
        <meta name="citation_date" content="2017/06/12"><meta name="citation_pdf_url" content="https://arxiv.org/pdf/1706.03762">
        <meta property="og:description" content="The dominant sequence transduction models.">
        <meta property="og:image" content="https://arxiv.org/static/arxiv-logo-fb.png">
        <p>${"Submission history and other links. ".repeat(20)}</p>`,
    });
    // Saved from the PDF itself.
    expect(await extractLink("https://arxiv.org/pdf/1706.03762")).toMatchObject({
      title: "Attention Is All You Need",
      author: "Ashish Vaswani et al.",
      description: "The dominant sequence transduction models.",
      publishedAt: "2017-06-12T00:00:00.000Z",
      typeHint: "article",
      imageUrl: null,
      text: null,
      paper: { pdfUrl: "https://arxiv.org/pdf/1706.03762" },
    });
  });

  it("tells pages for everyone from those shared by their link", async () => {
    const page = "<title>Our wedding plan</title><p>Two hundred guests.</p>";
    const plan = "https://plans.example/p/x7f";
    const robots = { "https://plans.example/robots.txt": "" };
    answering({ ...robots, [plan]: page });
    expect(await extractLink(plan)).toMatchObject({ found: true, unlisted: false });
    answering({ ...robots, [plan]: `<meta name="robots" content="noindex, follow">${page}` });
    expect(await extractLink(plan)).toMatchObject({ found: true, unlisted: true });
    answering({ ...robots, [plan]: page }, { "x-robots-tag": "noindex" });
    expect(await extractLink(plan)).toMatchObject({ found: true, unlisted: true });
    // These don't say it, but everyone knows what they're for.
    const shared = "https://docs.google.com/document/d/abc/edit";
    answering({ "https://docs.google.com/robots.txt": "", [shared]: page });
    expect(await extractLink(shared)).toMatchObject({ found: true, unlisted: true });
  });

  it("respects what a site forbids", async () => {
    answering({ "https://www.reddit.com/robots.txt": "User-agent: *\nDisallow: /" });
    expect(await extractLink("https://www.reddit.com/r/Goa")).toMatchObject({
      found: false,
      notes: ["Reddit doesn't allow automated access to this page, so only the link was kept."],
    });
    // A community isn't a post, so the service for posts wasn't asked.
    expect(web).toHaveBeenCalledTimes(1);
  });

  it("keeps the words of a post without the line below them", async () => {
    const html =
      '<blockquote><p lang="en">just setting up my twttr</p>&mdash; jack (@jack) <a href="https://x.com/jack/status/20">March 21, 2006</a></blockquote>';
    web.mockImplementation(
      async () => ({ body: Buffer.from(JSON.stringify({ author_name: "jack", html })) }) as never,
    );
    expect(await extractLink("https://x.com/jack/status/20")).toMatchObject({
      title: "just setting up my twttr",
      text: "just setting up my twttr",
      author: "jack",
    });
  });
});
