import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readPdf, textFromContentStream } from "./pdf";

/** A minimal PDF with a compressed text stream for each page. */
function makePdf(content: string, info = "/Title (Lemon Tart Recipe) /Author (Rose Baker)") {
  return makeBook([content], info);
}

function makeBook(contents: string[], info: string) {
  const pages = contents.flatMap((content) => {
    const stream = deflateSync(Buffer.from(content, "latin1"));
    return [
      Buffer.from(`4 0 obj << /Length ${stream.length} /Filter /FlateDecode >> stream\n`, "latin1"),
      stream,
      Buffer.from("\nendstream endobj\n", "latin1"),
    ];
  });
  return Buffer.concat([
    Buffer.from(
      [
        "%PDF-1.4",
        "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
        "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
        "3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj",
        "",
      ].join("\n"),
      "latin1",
    ),
    ...pages,
    Buffer.from(
      `5 0 obj << ${info} >> endobj\ntrailer << /Root 1 0 R /Info 5 0 R >>\n%%EOF`,
      "latin1",
    ),
  ]);
}

describe("readPdf", () => {
  it("reads the title, author, page count and text", async () => {
    const pdf = makePdf(
      "BT /F1 12 Tf 72 720 Td (Grandma\\'s lemon tart) Tj 0 -14 Td [(Mix the ) -300 (butter and sugar.)] TJ T* (Bake for 25 minutes at 180C.) Tj ET",
    );
    const info = await readPdf(pdf);
    expect(info.title).toBe("Lemon Tart Recipe");
    expect(info.author).toBe("Rose Baker");
    expect(info.pageCount).toBe(1);
    expect(info.text).toContain("Grandma's lemon tart");
    expect(info.text).toContain("Mix the butter and sugar.");
    expect(info.text).toContain("Bake for 25 minutes");
  });

  it("returns no text for scanned or unreadable documents (never garbage)", async () => {
    const binaryish = makePdf(
      `BT (${String.fromCharCode(1, 2, 3, 200, 201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218)}) Tj ET`,
      "",
    );
    const info = await readPdf(binaryish);
    expect(info.text).toBeNull();
    expect(info.title).toBeNull();
  });

  it("doesn't crash on damaged files", async () => {
    const info = await readPdf(
      Buffer.from("%PDF-1.4\n4 0 obj << /Filter /FlateDecode >> stream\nnot zlib\nendstream"),
    );
    expect(info.text).toBeNull();
  });

  it("reads the first pages of a book, and what it says about itself at its end", async () => {
    const page = (n: number) =>
      `BT ${`0 -14 Td (Page ${n} has lines like this one, about nothing.) Tj `.repeat(200)} ET`;
    const book = makeBook(
      Array.from({ length: 60 }, (_, n) => page(n)),
      "/Title (A Long Book)",
    );
    const info = await readPdf(book);
    expect(info.title).toBe("A Long Book");
    expect(info.text).toHaveLength(100_000);
    expect(info.text).toMatch(/^Page 0 has lines like this one, about nothing\.\nPage 0 has/);
    expect(info.text).toContain("Page 9 has");
    expect(info.text).not.toContain("Page 20 has");
  });

  it("lets others in while it reads for long", async () => {
    // Drawings, without a word.
    const drawing = "0 0 m 10 10 l S\n".repeat(120_000);
    const book = makeBook(
      Array.from({ length: 40 }, () => drawing),
      "/Title (Drawings)",
    );
    let others = 0;
    let reading = true;
    const visit = () => {
      others++;
      if (reading) setImmediate(visit);
    };
    setImmediate(visit);
    const info = await readPdf(book);
    reading = false;
    expect(info).toMatchObject({ title: "Drawings", text: null });
    expect(others).toBeGreaterThan(1);
  });

  it("decodes hex strings and line operators", () => {
    expect(textFromContentStream("BT <48656C6C6F> Tj T* (World) Tj ET")).toBe("Hello\nWorld");
  });
});
