import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { rowOffset, ScrollRow } from "./scroll-row";
import { TabLinks } from "./tab-links";
import { Tabs } from "./tabs";

describe("rowOffset", () => {
  const phone = { at: 0, width: 390 };

  it("brings a tab at the end into sight, as on Community Maps", () => {
    const at = rowOffset(phone, { left: 392, right: 431 });
    expect(at + phone.width).toBeGreaterThan(431);
    expect(at).toBeLessThan(392);
  });

  it("leaves the row alone while the chosen one is in sight", () => {
    expect(rowOffset(phone, { left: 16, right: 80 })).toBe(0);
    expect(rowOffset({ at: 120, width: 390 }, { left: 200, right: 300 })).toBe(120);
  });

  it("goes back for one that was scrolled past", () => {
    expect(rowOffset({ at: 300, width: 390 }, { left: 16, right: 80 })).toBe(0);
    expect(rowOffset({ at: 300, width: 390 }, { left: 200, right: 280 })).toBe(156);
  });

  it("moves on a little for one at the very edge, so that the next one peeks out", () => {
    expect(rowOffset(phone, { left: 300, right: 380 })).toBe(34);
  });

  it("starts at the beginning of one that's wider than the row", () => {
    expect(rowOffset({ at: 0, width: 200 }, { left: 100, right: 400 })).toBe(56);
  });
});

describe("rows that scroll sideways", () => {
  it("are the same kind of row for tabs, linked tabs and chips", () => {
    const row = /class="[^"]*overflow-x-auto[^"]*motion-safe:scroll-smooth/;
    expect(renderToStaticMarkup(createElement(ScrollRow, { role: "group" }))).toMatch(row);
    expect(
      renderToStaticMarkup(
        createElement(Tabs, { label: "Tabs", items: [{ value: "a", label: "A", content: "a" }] }),
      ),
    ).toMatch(row);
    expect(TabLinks({ label: "Links", items: [] }).type).toBe(ScrollRow);
  });
});
