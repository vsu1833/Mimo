import { describe, expect, it } from "vitest";
import { parsePage } from "../html";
import { youtubeId } from "@/features/library/links";
import { lengthInWords } from "../notes";
import { repositoryIn } from "./github";
import { paperFrom, paperPage, wholePaperPage } from "./paper";
import { leadOf, readWatchPage } from "./youtube";

describe("a video's page", () => {
  const player = {
    videoDetails: {
      videoId: "aircAruvnKk",
      title: 'Why {braces} and "quotes" don\'t end it',
      lengthSeconds: "1120",
      keywords: ["maths", "neural network"],
      shortDescription: "What are the neurons?\n0:00 Intro};var x",
      author: "3Blue1Brown",
    },
    microformat: {
      playerMicroformatRenderer: {
        publishDate: "2017-10-05T07:00:00-07:00",
        thumbnail: { thumbnails: [{ url: "https://i.ytimg.com/vi/a/max.jpg", width: 1280 }] },
      },
    },
    captions: { playerCaptionsTracklistRenderer: { captionTracks: [{}] } },
  };
  const page = (data: unknown) =>
    `<html><script>var ytInitialPlayerResponse = ${JSON.stringify(data)};var meta = {};</script>`;

  it("says how long it is and all its maker wrote about it", () => {
    expect(readWatchPage(page(player))).toEqual({
      title: 'Why {braces} and "quotes" don\'t end it',
      author: "3Blue1Brown",
      description: "What are the neurons?\n0:00 Intro};var x",
      seconds: 1120,
      topics: ["maths", "neural network"],
      publishedAt: "2017-10-05T07:00:00-07:00",
      imageUrl: "https://i.ytimg.com/vi/a/max.jpg",
      captions: true,
      unlisted: false,
    });
  });

  it("says when only whoever has its link can find it", () => {
    const microformat = { playerMicroformatRenderer: { isUnlisted: true } };
    expect(readWatchPage(page({ ...player, microformat }))?.unlisted).toBe(true);
  });

  it("may be something else entirely", () => {
    expect(readWatchPage("<html><title>Before you continue</title></html>")).toBeNull();
    expect(readWatchPage(page({ playabilityStatus: { status: "ERROR" } }))).toBeNull();
    expect(readWatchPage('ytInitialPlayerResponse = {"videoDetails": {')).toBeNull();
  });

  it("has an id, unless it's a channel", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=aircAruvnKk&t=60")).toBe("aircAruvnKk");
    expect(youtubeId("https://www.youtube.com/shorts/aircAruvnKk")).toBe("aircAruvnKk");
    expect(youtubeId("https://www.youtube.com/@3blue1brown")).toBeNull();
    expect(youtubeId("https://www.youtube.com/watch?v=<script>")).toBeNull();
    expect(youtubeId("https://vimeo.com/watch?v=aircAruvnKk")).toBeNull();
  });

  it("tells its length in words", () => {
    expect([45, 1120, 3600, 3725].map(lengthInWords)).toEqual([
      "45 sec",
      "19 min",
      "1 hr",
      "1 hr 2 min",
    ]);
  });

  it("begins its description with what it's about", () => {
    expect(
      leadOf(
        "#bread #baking\nHow a starter works, and why yours died. It takes a week and hardly any effort at all.\nSupport me: https://patreon.com/x\n\nChapters\n0:00 Intro",
      ),
    ).toBe(
      "How a starter works, and why yours died. It takes a week and hardly any effort at all.",
    );
    expect(leadOf("https://example.com\n0:00 Intro")).toBeNull();
    expect(leadOf(`${"One sentence. ".repeat(80)}`)!.length).toBeLessThanOrEqual(600);
  });
});

describe("a project on GitHub", () => {
  it("is its front page only", () => {
    expect(repositoryIn("https://github.com/expressjs/express")).toEqual({
      owner: "expressjs",
      name: "express",
    });
    expect(repositoryIn("https://github.com/vercel/next.js.git")?.name).toBe("next.js");
    for (const other of [
      "https://github.com/expressjs",
      "https://github.com/expressjs/express/issues/1",
      "https://github.com/topics/react",
      "https://gist.github.com/a/b",
      "https://example.com/a/b",
    ]) {
      expect(repositoryIn(other), other).toBeNull();
    }
  });
});

describe("a research paper", () => {
  it("is known by what its page tells catalogues", () => {
    const page = parsePage(
      `<meta name="citation_title" content="Attention Is All You Need">
       <meta name="citation_author" content="Vaswani, Ashish"><meta name="citation_author" content="Noam Shazeer">
       <meta name="citation_date" content="2017/6/12"><meta name="citation_doi" content="https://doi.org/10.1000/x">
       <meta name="citation_pdf_url" content="/pdf/1706.03762"><meta name="citation_abstract" content="<p>The dominant models</p>">`,
      "https://arxiv.org/abs/1706.03762",
    );
    expect(paperFrom(page, "https://arxiv.org/abs/1706.03762")).toEqual({
      authors: ["Ashish Vaswani", "Noam Shazeer"],
      journal: null,
      doi: "10.1000/x",
      publishedAt: "2017-06-12",
      abstract: "The dominant models",
      pdfUrl: "https://arxiv.org/pdf/1706.03762",
    });
    expect(paperFrom(parsePage("<title>Blog</title>", "https://a.b"), "https://a.b")).toBeNull();
  });

  it("on arXiv is looked up on the page about it", () => {
    expect(paperPage("https://arxiv.org/pdf/1706.03762v7")).toBe(
      "https://arxiv.org/abs/1706.03762v7",
    );
    expect(paperPage("https://arxiv.org/pdf/hep-th/9901001.pdf")).toBe(
      "https://arxiv.org/abs/hep-th/9901001",
    );
    expect(paperPage("https://example.com/pdf/1.pdf")).toBe("https://example.com/pdf/1.pdf");
  });

  it("on arXiv is read whole on its web page", () => {
    expect(wholePaperPage("https://arxiv.org/abs/1706.03762")).toBe(
      "https://arxiv.org/html/1706.03762",
    );
    expect(wholePaperPage("https://www.arxiv.org/pdf/1706.03762v7.pdf")).toBe(
      "https://arxiv.org/html/1706.03762v7",
    );
    expect(wholePaperPage("https://example.com/abs/1706.03762")).toBeNull();
  });
});
