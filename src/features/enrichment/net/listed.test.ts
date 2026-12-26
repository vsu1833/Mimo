import { describe, expect, it } from "vitest";
import { asksNotToBeFound, sharedByLink } from "./listed";

describe("pages that only open for whoever has their link", () => {
  it("are where people keep their own files", () => {
    expect(sharedByLink("https://docs.google.com/document/d/abc/edit?usp=sharing")).toBe(true);
    expect(sharedByLink("https://www.dropbox.com/scl/fi/abc/plan.pdf?rlkey=x")).toBe(true);
    expect(sharedByLink("https://contoso-my.sharepoint.com/:w:/g/personal/abc")).toBe(true);
    expect(sharedByLink("https://en.wikipedia.org/wiki/Dropbox")).toBe(false);
    expect(sharedByLink("https://notdropbox.com/")).toBe(false);
    expect(sharedByLink("https://developers.google.com/docs/api")).toBe(false);
  });

  it("or say so themselves", () => {
    expect(asksNotToBeFound("noindex, nofollow, nosnippet")).toBe(true);
    expect(asksNotToBeFound("nofollow,noindex")).toBe(true);
    expect(asksNotToBeFound(undefined, "NONE")).toBe(true);
    expect(asksNotToBeFound("googlebot: noindex")).toBe(true);
    expect(asksNotToBeFound(["noarchive", "noindex"])).toBe(true);
  });

  it("and aren't those with something else to say to search engines", () => {
    expect(asksNotToBeFound(undefined, undefined)).toBe(false);
    expect(asksNotToBeFound("index, follow, max-image-preview:large")).toBe(false);
    expect(asksNotToBeFound("bingbot: noarchive", "NOODP, NOYDIR")).toBe(false);
    expect(asksNotToBeFound("noimageindex")).toBe(false);
    expect(asksNotToBeFound("bingbot: noindex")).toBe(false);
  });
});
