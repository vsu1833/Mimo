import { describe, expect, it } from "vitest";
import { atLeast, pictureHeight, tall, textHeight, textLength } from "./wall";

/** What a browser makes of one of these, for a column this wide. */
function pixels(height: string, column: number) {
  const words = height
    .replaceAll("var(--column)", `${column}`)
    .replaceAll("round(up, ", "Math.ceil(")
    .replaceAll(", 1)", ")")
    .replaceAll("min(", "Math.min(")
    .replaceAll("max(", "Math.max(")
    .replaceAll("calc", "")
    .replaceAll("px", "");
  return new Function(`return ${words}`)() as number;
}

const style = { size: 14, line: 20, most: 2, beside: 36 };

describe("how tall a card on a wall is", () => {
  it("knows wide letters from narrow ones", () => {
    expect(textLength("mmmm")).toBeGreaterThan(2 * textLength("illi"));
    expect(textLength("")).toBe(0);
    expect(textLength("千と千尋の神隠し")).toBe(8);
  });

  it("counts the lines a title takes in its column", () => {
    const short = textHeight("Amélie", style);
    const long = textHeight("Le fabuleux destin d'Amélie Poulain", style);
    expect(pixels(short, 205)).toBe(20);
    expect(pixels(long, 205)).toBe(40);
    // With room enough, it's on one line.
    expect(pixels(long, 400)).toBe(20);
  });

  it("cuts a text off after its last line", () => {
    const story = "a house of endless halls ".repeat(40);
    expect(pixels(textHeight(story, { ...style, most: 5 }), 205)).toBe(100);
  });

  it("gives every line of a note its own, also an empty one", () => {
    const note = "Pack\n\nRain jacket\nCamera";
    expect(pixels(textHeight(note, { ...style, most: 9 }), 205)).toBe(80);
    // Lines past the last one don't make it any longer to say.
    expect(textHeight("a\n".repeat(500), style).length).toBeLessThan(200);
  });

  it("makes a picture as tall as its shape says", () => {
    expect(pixels(pictureHeight(2 / 3), 200)).toBeCloseTo(300, 0);
    expect(pixels(pictureHeight(16 / 9), 320)).toBeCloseTo(180, 0);
  });

  it("adds up what's above each other", () => {
    const { "--tall": height } = tall(pictureHeight(1), 12, "20px") as { "--tall": string };
    expect(pixels(height, 200)).toBe(232);
    expect(pixels(atLeast(128, 60, "20px"), 200)).toBe(128);
    expect(pixels(atLeast(128, 160, "20px"), 200)).toBe(180);
  });
});
