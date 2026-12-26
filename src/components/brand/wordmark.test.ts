import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BrandMark, Wordmark } from "./wordmark";

const drawing = (svg: string) => [...svg.matchAll(/ d="([^"]+)"/g)].map(([, d]) => d);

it("shows the same penguin in the app and on its icon", () => {
  const icon = readFileSync(new URL("../../app/icon.svg", import.meta.url), "utf8");
  const mark = renderToStaticMarkup(createElement(BrandMark));
  expect(drawing(icon)).toHaveLength(2);
  expect(drawing(icon)).toEqual(drawing(mark));
});

it("says its name to those who can't see it", () => {
  expect(renderToStaticMarkup(createElement(Wordmark))).toContain('role="img" aria-label="Mimi"');
});
