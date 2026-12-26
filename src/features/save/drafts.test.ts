import { describe, expect, it } from "vitest";
import { typedOr } from "./drafts";

describe("a box with a suggestion in it", () => {
  it("shows the suggestion until something is typed", () => {
    expect(typedOr(undefined, "Kintsugi")).toBe("Kintsugi");
    expect(typedOr("Golden repairs", "Kintsugi")).toBe("Golden repairs");
  });

  it("stays empty once it's been emptied, so a new title isn't added to the old one", () => {
    expect(typedOr("", "Kintsugi")).toBe("");
  });
});
