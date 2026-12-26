import { describe, expect, it } from "vitest";
import {
  cleanText,
  deriveTitle,
  itemUpdateSchema,
  linkSaveSchema,
  quickNoteSchema,
  uploadSaveSchema,
} from "./schema";

describe("deriveTitle", () => {
  it("uses the first non-empty line", () => {
    expect(deriveTitle("\n  Groceries\nmilk\neggs")).toBe("Groceries");
  });

  it("cuts long lines at a word boundary, keeping it a prefix of the text", () => {
    const text =
      "This is a long thought about the way small rituals shape the rest of an ordinary day";
    const title = deriveTitle(text);
    expect(title.length).toBeLessThanOrEqual(80);
    expect(text.startsWith(title)).toBe(true);
    expect(title.endsWith(" ")).toBe(false);
  });
});

describe("quickNoteSchema", () => {
  it("trims and requires text", () => {
    expect(quickNoteSchema.safeParse({ mode: "note", text: "   " }).success).toBe(false);
    expect(quickNoteSchema.parse({ mode: "note", text: "  hi  " }).text).toBe("hi");
  });

  it("only allows notes and quotes", () => {
    expect(quickNoteSchema.safeParse({ mode: "recipe", text: "x" }).success).toBe(false);
  });

  it("turns an empty attribution into null and limits its length", () => {
    expect(quickNoteSchema.parse({ mode: "quote", text: "x", attribution: " " }).attribution).toBe(
      null,
    );
    expect(
      quickNoteSchema.safeParse({ mode: "quote", text: "x", attribution: "a".repeat(121) }).success,
    ).toBe(false);
  });

  it("limits the text length", () => {
    expect(quickNoteSchema.safeParse({ mode: "note", text: "a".repeat(20001) }).success).toBe(
      false,
    );
  });
});

describe("itemUpdateSchema", () => {
  const valid = {
    type: "note",
    title: "Title",
    description: "",
    notes: "",
    status: "saved",
    attribution: "",
    sourceTitle: "",
  };

  it("normalizes empty optional fields to null", () => {
    expect(itemUpdateSchema.parse(valid)).toMatchObject({
      description: null,
      notes: null,
      attribution: null,
      sourceTitle: null,
    });
  });

  it("rejects unknown types and statuses, and empty titles", () => {
    expect(itemUpdateSchema.safeParse({ ...valid, type: "spaceship" }).success).toBe(false);
    expect(itemUpdateSchema.safeParse({ ...valid, status: "done" }).success).toBe(false);
    expect(itemUpdateSchema.safeParse({ ...valid, title: "  " }).success).toBe(false);
  });

  it("limits field lengths", () => {
    expect(itemUpdateSchema.safeParse({ ...valid, title: "a".repeat(301) }).success).toBe(false);
    expect(itemUpdateSchema.safeParse({ ...valid, notes: "a".repeat(5001) }).success).toBe(false);
  });
});

describe("save schemas", () => {
  it("validates and normalizes links", () => {
    const parsed = linkSaveSchema.parse({
      url: "example.com/post",
      type: "article",
      title: "  A post\n",
      description: "",
      notes: "",
    });
    expect(parsed).toMatchObject({
      url: "https://example.com/post",
      title: "A post",
      description: null,
      notes: null,
      allowDuplicate: false,
    });
    expect(
      linkSaveSchema.safeParse({
        url: "javascript:alert(1)",
        type: "article",
        title: "x",
        description: "",
        notes: "",
      }).success,
    ).toBe(false);
    expect(
      linkSaveSchema.safeParse({
        url: "https://a.com",
        type: "nope",
        title: "x",
        description: "",
        notes: "",
      }).success,
    ).toBe(false);
    expect(
      linkSaveSchema.safeParse({
        url: "https://a.com",
        type: "article",
        title: " ",
        description: "",
        notes: "",
      }).success,
    ).toBe(false);
  });

  it("strips invisible control characters from text", () => {
    expect(cleanText("a\u0000b\u200bc\r\nd")).toBe("abc\nd");
    const parsed = quickNoteSchema.parse({ mode: "note", text: "\u0007hello\u202e" });
    expect(parsed.text).toBe("hello");
  });

  it("validates uploads", () => {
    const base = {
      kind: "image",
      uploadId: "5b4b1ad6-1f4f-4cf1-9f43-3c6c2f6d1b8e",
      type: "image",
      title: "Photo",
      description: "",
      notes: "",
      fileName: "photo.png",
    };
    expect(uploadSaveSchema.safeParse(base).success).toBe(true);
    expect(uploadSaveSchema.safeParse({ ...base, uploadId: "../other-user" }).success).toBe(false);
    expect(uploadSaveSchema.safeParse({ ...base, kind: "exe" }).success).toBe(false);
    expect(uploadSaveSchema.safeParse({ ...base, width: -1 }).success).toBe(false);
  });
});
