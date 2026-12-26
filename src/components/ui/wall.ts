import type { CSSProperties } from "react";

/**
 * How tall a card on a wall is, said before it's drawn. It depends on how wide
 * a column is, which only the browser knows, so all of this is CSS that works
 * it out from `--column` (see `wall` in globals.css). A guess that's a line off
 * leaves a little more or less room under a card, and nothing overlaps.
 */

/** Roughly how wide each kind of letter is, for its size. */
const LETTERS: [RegExp, number][] = [
  [/[ilj|I.,:;'’‘!() ]/, 0.26],
  [/[rtf1/"“”*-]/, 0.4],
  [/[mwMW@%—]/, 0.88],
  [/[A-ZÀ-Þ&]/, 0.69],
  [/[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7ff\uf900-\ufaff\uff00-\uff60]/, 1],
];
const OTHER_LETTERS = 0.575;

/** How long a text is on a single line, for its size. */
export function textLength(text: string) {
  let length = 0;
  for (const letter of text) {
    length += LETTERS.find(([letters]) => letters.test(letter))?.[1] ?? OTHER_LETTERS;
  }
  return length;
}

export interface TextStyle {
  /** Of its letters, in pixels. */
  size: number;
  /** Of one line, in pixels. */
  line: number;
  /** The lines it's cut off after. */
  most: number;
  /**
   * What it can't use of its column, in pixels: the card's edge, a button, and
   * in a longer text the end of a line, where the next word didn't fit.
   */
  beside: number;
  /** How wide its letters run, compared with regular ones. */
  run?: number;
}

/** How tall a text is once it has wrapped. */
export function textHeight(text: string, { size, line, most, beside, run = 1 }: TextStyle): string {
  const lines = text
    .split("\n")
    .slice(0, most)
    .map((words) => {
      const length = Math.ceil(textLength(words) * size * run);
      return length ? `round(up, ${length}px / (var(--column) - ${beside}px), 1)` : "1";
    });
  return `min(${lines.join(" + ")}, ${most}) * ${line}px`;
}

/** On a wall, no picture is a tower or a strip. */
const TALLEST = 0.5;
const LOWEST = 2.4;

/** The shape a picture has on a wall where each keeps its own; a likely one while it isn't known. */
export function naturalRatio(
  size: { width: number; height: number } | null | undefined,
  cover: boolean,
) {
  if (!size) return cover ? 2 / 3 : 4 / 3;
  return Math.min(LOWEST, Math.max(TALLEST, size.width / size.height));
}

/** How tall a picture is that's as wide as its column. */
export function pictureHeight(ratio: number): string {
  return `var(--column) / ${Number(ratio.toFixed(3))}`;
}

/** Something in a card: a height worked out as above, or one in pixels. */
export type Height = string | number;

const sum = (heights: Height[]) =>
  heights.map((height) => (typeof height === "number" ? `${height}px` : height)).join(" + ");

/** What's above each other together, but no less than this. */
export function atLeast(pixels: number, ...heights: Height[]): string {
  return `max(${pixels}px, ${sum(heights)})`;
}

/** For the style of a card: as tall as what's above each other in it. */
export function tall(...heights: Height[]): CSSProperties {
  return { "--tall": `calc(${sum(heights)})` } as CSSProperties;
}
