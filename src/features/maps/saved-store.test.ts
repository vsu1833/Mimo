import { describe, expect, it } from "vitest";
import { mapSavedChanged, savedSince } from "./saved-store";

describe("saved maps", () => {
  it("go by what was done here since the page was read, and by the page after that", () => {
    expect(savedSince("lisbon", false, 1000)).toBe(false);
    mapSavedChanged("lisbon", true, 2000);
    // The page from before, opened again.
    expect(savedSince("lisbon", false, 1000)).toBe(true);
    // One that was read later knows better: it was taken out on another device.
    expect(savedSince("lisbon", false, 3000)).toBe(false);
    expect(savedSince("porto", true, 1000)).toBe(true);
  });
});
