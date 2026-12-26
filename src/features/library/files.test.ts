import { describe, expect, it } from "vitest";
import {
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  fileProblem,
  formatBytes,
  looksLikeScreenshot,
  safeFileName,
  sniffMime,
  titleFromFileName,
} from "./files";

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(
    values.flatMap((value) =>
      typeof value === "string" ? [...value].map((char) => char.charCodeAt(0)) : [value],
    ),
  );

describe("sniffMime", () => {
  it("identifies allowed formats from their first bytes", () => {
    expect(sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffMime(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffMime(bytes("GIF89a"))).toBe("image/gif");
    expect(sniffMime(bytes("RIFF", 0, 0, 0, 0, "WEBP"))).toBe("image/webp");
    expect(sniffMime(bytes(0, 0, 0, 0x20, "ftypavif"))).toBe("image/avif");
    expect(sniffMime(bytes("%PDF-1.7"))).toBe("application/pdf");
  });

  it("rejects everything else, whatever the file claims to be", () => {
    expect(sniffMime(bytes("<html><script>"))).toBeNull();
    expect(sniffMime(bytes("<svg xmlns="))).toBeNull();
    expect(sniffMime(bytes("MZ", 0x90, 0))).toBeNull();
    expect(sniffMime(bytes(0, 0, 0, 0x18, "ftypheic"))).toBeNull();
    expect(sniffMime(new Uint8Array())).toBeNull();
  });
});

describe("fileProblem", () => {
  it("accepts supported files within the limits", () => {
    expect(fileProblem("image", { type: "image/png", size: 1000 })).toBeNull();
    expect(fileProblem("pdf", { type: "application/pdf", size: MAX_PDF_BYTES })).toBeNull();
  });

  it("explains what's wrong", () => {
    expect(fileProblem("image", { type: "image/png", size: 0 })).toMatch(/empty/);
    expect(fileProblem("image", { type: "image/svg+xml", size: 10 })).toMatch(/JPEG, PNG/);
    expect(fileProblem("image", { type: "image/heic", size: 10, name: "IMG_1.HEIC" })).toMatch(
      /HEIC/,
    );
    expect(fileProblem("image", { type: "application/pdf", size: 10 })).toMatch(/JPEG, PNG/);
    expect(fileProblem("pdf", { type: "image/png", size: 10 })).toMatch(/PDF/);
    expect(fileProblem("image", { type: "image/jpeg", size: MAX_IMAGE_BYTES + 1 })).toMatch(
      /limit is 20 MB/,
    );
    expect(fileProblem("pdf", { type: "application/pdf", size: MAX_PDF_BYTES + 1 })).toMatch(
      /limit is 25 MB/,
    );
    // Not "That file is 20 MB. The limit is 20 MB."
    expect(fileProblem("image", { type: "image/jpeg", size: MAX_IMAGE_BYTES + 1 })).toBe(
      "That file is 20.1 MB. The limit is 20 MB.",
    );
  });
});

describe("file names", () => {
  it("makes titles from file names", () => {
    expect(titleFromFileName("Trip_to_Lisbon.jpeg")).toBe("Trip to Lisbon");
    expect(titleFromFileName("menu.pdf")).toBe("menu");
  });

  it("spots pasted screenshots", () => {
    expect(looksLikeScreenshot("image.png")).toBe(true);
    expect(looksLikeScreenshot("Screenshot 2026-12-19.png")).toBe(true);
    expect(looksLikeScreenshot("holiday.jpg")).toBe(false);
  });

  it("keeps download names safe", () => {
    expect(safeFileName('../../etc/"passwd"\u0000.pdf')).toBe("....etcpasswd.pdf");
    expect(safeFileName("")).toBe("file");
  });

  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5 MB");
  });
});
