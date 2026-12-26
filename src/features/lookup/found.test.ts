import { describe, expect, it } from "vitest";
import { checkFound } from "./found";

const film = {
  title: "3 Idiots",
  description: "A 2009 film.",
  details: { year: "2009", director: "Rajkumar Hirani", owner: "someone else" },
  imageUrl: "https://upload.wikimedia.org/wikipedia/en/d/df/3_idiots_poster.jpg",
  url: "https://en.wikipedia.org/wiki/3_Idiots",
  source: "Not Wikipedia",
};

describe("details read by the browser", () => {
  it("keeps what a film can have, and names the source itself", () => {
    expect(checkFound("movie", film)).toEqual({
      title: "3 Idiots",
      description: "A 2009 film.",
      details: { year: "2009", director: "Rajkumar Hirani" },
      imageUrl: film.imageUrl,
      url: film.url,
      source: "Wikipedia",
    });
  });

  it("doesn't take a link that isn't the source's own page", () => {
    for (const url of [
      "https://example.com/wiki/3_Idiots",
      "https://en.wikipedia.org.example.com/wiki/3_Idiots",
      "http://en.wikipedia.org/wiki/3_Idiots",
      "javascript:alert(1)",
      "not a link",
    ]) {
      expect(checkFound("movie", { ...film, url })).toBeNull();
    }
    expect(checkFound("book", film)).toBeNull();
    expect(
      checkFound("book", { ...film, url: "https://openlibrary.org/works/OL21745884W" }),
    ).not.toBeNull();
  });

  it("leaves out a picture from anywhere else", () => {
    for (const imageUrl of [
      "https://example.com/poster.jpg",
      "http://169.254.169.254/latest/meta-data",
      "http://upload.wikimedia.org/a.jpg",
      "https://upload.wikimedia.org.example.com/a.jpg",
    ]) {
      expect(checkFound("movie", { ...film, imageUrl })?.imageUrl).toBeNull();
    }
  });

  it("asks for them again when something is missing or absurd", () => {
    for (const broken of [
      undefined,
      null,
      "3 Idiots",
      { ...film, title: "  " },
      { ...film, title: "x".repeat(1001) },
      { ...film, details: { year: { nested: true } } },
    ]) {
      expect(checkFound("movie", broken)).toBeNull();
    }
  });
});
