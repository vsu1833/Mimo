import { describe, expect, it } from "vitest";
import { isSameWork } from "./same-work";

describe("isSameWork", () => {
  it("tells films with one title apart by their year", () => {
    const dune = { year: "2021", director: "Denis Villeneuve" };
    expect(isSameWork("movie", { year: "2021" }, dune)).toBe(true);
    expect(isSameWork("movie", { year: "1984" }, dune)).toBe(false);
    // The same people made another one.
    expect(isSameWork("movie", { year: "2024", director: "Denis Villeneuve" }, dune)).toBe(false);
  });

  it("goes by who made it when the year isn't known", () => {
    const matrix = { year: "1999", director: "Lana Wachowski, Lilly Wachowski" };
    expect(isSameWork("movie", { director: "Lilly Wachowski and Lana Wachowski" }, matrix)).toBe(
      true,
    );
    expect(isSameWork("movie", { director: "Someone Else" }, matrix)).toBe(false);
  });

  it("knows a book by its author, whatever edition it is", () => {
    const hobbit = { year: "1937", author: "J.R.R. Tolkien" };
    expect(isSameWork("book", { year: "2012", author: "J. R. R. Tolkien" }, hobbit)).toBe(true);
    expect(isSameWork("book", { year: "1937", author: "Another" }, hobbit)).toBe(false);
    expect(isSameWork("book", { year: "1937" }, hobbit)).toBe(true);
  });

  it("doesn't guess", () => {
    expect(isSameWork("game", {}, { year: "2019", developer: "Mobius Digital" })).toBe(false);
    expect(isSameWork("tv_show", { year: "2022" }, {})).toBe(false);
  });
});
