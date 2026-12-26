import { describe, expect, it } from "vitest";
import { wallFor } from "./wall";

describe("the rows a list gets", () => {
  it("are covers where everything has one", () => {
    expect(wallFor(["movie"])).toBe("covers");
    expect(wallFor(["movie", "book", "movie"])).toBe("covers");
  });

  it("stand upright for places and recipes, also among covers", () => {
    expect(wallFor(["place"])).toBe("grid");
    expect(wallFor(["recipe", "movie"])).toBe("grid");
  });

  it("are wide for what's saved from the internet, and where anything may turn up", () => {
    expect(wallFor(["video", "article"])).toBe("wide");
    expect(wallFor(["movie", "video"])).toBe("wide");
    expect(wallFor([])).toBe("wide");
  });
});
