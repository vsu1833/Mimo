import { describe, expect, it } from "vitest";
import { layoutFor, toLayoutChoice } from "./layouts";
import { naturalWallFor, wallFor } from "./wall";

describe("how a list is shown", () => {
  it("is as chosen in this browser", () => {
    for (const choice of ["grid", "masonry", "list"] as const) {
      expect(toLayoutChoice(choice)).toBe(choice);
      expect(layoutFor(choice, "covers")).toBe(choice);
      expect(layoutFor(choice, "wide")).toBe(choice);
    }
  });

  it("suits what's in it for as long as nobody chose", () => {
    for (const unknown of [undefined, "", "mosaic"]) expect(toLayoutChoice(unknown)).toBe("auto");
    expect(layoutFor("auto", wallFor(["movie"]))).toBe("grid");
    expect(layoutFor("auto", wallFor(["movie", "article"]))).toBe("masonry");
    expect(layoutFor("auto", wallFor(["place"]))).toBe("masonry");
    expect(layoutFor("auto", wallFor([]))).toBe("masonry");
  });

  it("has only covers in even rows of its own accord", () => {
    expect(naturalWallFor(["book", "tv_show"])).toBe("covers");
    expect(naturalWallFor(["book", "quote"])).toBe("masonry");
    expect(naturalWallFor([])).toBe("masonry");
  });
});
