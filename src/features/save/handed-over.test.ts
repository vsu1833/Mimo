import { describe, expect, it } from "vitest";
import { handedOver, linkIn, pasted } from "./handed-over";

describe("linkIn", () => {
  it("tells an address from a name", () => {
    expect(linkIn(" https://example.com/a ")).toBe("https://example.com/a");
    expect(linkIn("www.example.com")).toBe("https://www.example.com");
    expect(linkIn("example.com/a")).toBe("https://example.com/a");
    expect(linkIn("Interstellar")).toBeNull();
    expect(linkIn("Dr. Strange")).toBeNull();
    expect(linkIn("see https://example.com")).toBeNull();
    expect(linkIn("javascript:alert(1)")).toBeNull();
  });
});

describe("what another app hands over", () => {
  it("is a link, wherever the app puts its address", () => {
    const url = "https://youtu.be/aircAruvnKk?si=abc";
    expect(handedOver({ url, title: "Neural networks" })).toEqual({
      add: "link",
      url,
      title: "Neural networks",
    });
    expect(handedOver({ text: `Watch this: ${url}`, title: "" })).toEqual({ add: "link", url });
    expect(handedOver({ title: url })).toEqual({ add: "link", url });
    expect(handedOver({ url: "example.com/recipe" })).toEqual({
      add: "link",
      url: "https://example.com/recipe",
    });
  });

  it("leaves out what only surrounds the address", () => {
    const wiki = "https://en.wikipedia.org/wiki/Mercury_(planet)";
    expect(handedOver({ text: `Look (${wiki}).` })).toMatchObject({ url: wiki });
    expect(handedOver({ text: `“${wiki}”, he said` })).toMatchObject({ url: wiki });
    expect(handedOver({ text: "Read https://example.com/a!" })).toMatchObject({
      url: "https://example.com/a",
    });
  });

  it("is a note when there's no address in it", () => {
    expect(handedOver({ title: "Idea", text: "Bake more bread" })).toEqual({
      add: "note",
      text: "Idea\n\nBake more bread",
    });
    expect(handedOver({ title: "Same", text: "Same" })).toEqual({ add: "note", text: "Same" });
  });

  it("starts with the search box when there's nothing", () => {
    expect(handedOver({})).toEqual({ find: "all" });
    expect(handedOver({ url: " ", text: "" })).toEqual({ find: "all" });
  });

  it("only takes web addresses for links", () => {
    expect(handedOver({ url: "javascript:alert(1)" })).toEqual({ find: "all" });
    expect(handedOver({ url: "file:///etc/passwd", text: "hello" })).toEqual({
      add: "note",
      text: "hello",
    });
  });
});

describe("something pasted on a page", () => {
  const url = "https://example.com/a";
  const file = (type: string) => ({ type, name: "x" }) as File;

  it("is saved when it's a link, a picture or a PDF", () => {
    expect(pasted([], url)).toEqual({ add: "link", url });
    expect(pasted([], `You have to read this ${url}`)).toEqual({ add: "link", url });
    expect(pasted([file("image/png")], "")).toMatchObject({ add: "image" });
    expect(pasted([file("application/pdf")], "")).toMatchObject({ add: "pdf" });
  });

  it("is left alone when it's anything else", () => {
    expect(pasted([], "Interstellar")).toBeNull();
    expect(pasted([], `${url} or https://example.com/b`)).toBeNull();
    expect(pasted([], `${"word ".repeat(200)}${url}`)).toBeNull();
    expect(pasted([file("text/plain")], "")).toBeNull();
  });
});
