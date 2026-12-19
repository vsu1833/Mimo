import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatMonthYear,
  formatDuration,
  formatMinutes,
  formatPrice,
  formatPriceLevel,
  pluralize,
} from "./format";

describe("format helpers", () => {
  it("formats dates in UTC", () => {
    expect(formatDate("2026-12-01T23:30:00Z")).toBe("Dec 1");
    expect(formatMonthYear("2026-12-31T23:30:00Z")).toBe("December 2026");
  });

  it("formats durations", () => {
    expect(formatDuration(768)).toBe("12:48");
    expect(formatDuration(3725)).toBe("1:02:05");
  });

  it("formats minutes", () => {
    expect(formatMinutes(25)).toBe("25 min");
    expect(formatMinutes(180)).toBe("3 hr");
    expect(formatMinutes(95)).toBe("1 hr 35 min");
  });

  it("formats prices and price levels", () => {
    expect(formatPrice(64, "EUR")).toBe("€64");
    expect(formatPrice(12.5, "USD")).toBe("$12.50");
    expect(formatPriceLevel(2)).toBe("€€");
  });

  it("pluralizes", () => {
    expect(pluralize(1, "save")).toBe("1 save");
    expect(pluralize(1200, "follower")).toBe("1.2K followers");
  });
});
