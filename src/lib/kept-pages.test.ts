import { describe, expect, it } from "vitest";
import { pagesOutdated, takeOutdated } from "./kept-pages";

describe("kept pages", () => {
  it("are read again once after a change, however many changes there were", () => {
    expect(takeOutdated()).toBe(false);
    pagesOutdated();
    pagesOutdated();
    expect(takeOutdated()).toBe(true);
    expect(takeOutdated()).toBe(false);
  });
});
