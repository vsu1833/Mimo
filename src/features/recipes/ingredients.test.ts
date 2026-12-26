import { describe, expect, it } from "vitest";

import {
  findTimers,
  formatAmount,
  formatClock,
  joinIngredient,
  parseIngredient,
  parseServings,
  scaleIngredient,
} from "./ingredients";

describe("parseIngredient", () => {
  it("reads amount, unit and name", () => {
    expect(parseIngredient("2 cups flour, sifted")).toMatchObject({
      amount: 2,
      unit: "cups",
      quantity: "2 cups",
      name: "flour, sifted",
    });
  });

  it("handles fractions, mixed numbers and unicode fractions", () => {
    expect(parseIngredient("1/2 tsp salt").amount).toBe(0.5);
    expect(parseIngredient("1 1/2 cups milk").amount).toBe(1.5);
    expect(parseIngredient("1½ cups milk").amount).toBe(1.5);
    expect(parseIngredient("¾ cup sugar")).toMatchObject({
      amount: 0.75,
      unit: "cup",
      name: "sugar",
    });
  });

  it("handles attached units, ranges and unitless counts", () => {
    expect(parseIngredient("200g butter")).toMatchObject({
      amount: 200,
      unit: "g",
      name: "butter",
    });
    expect(parseIngredient("2-3 cloves garlic")).toMatchObject({
      amount: 2,
      amountMax: 3,
      unit: "cloves",
      name: "garlic",
    });
    expect(parseIngredient("3 eggs")).toMatchObject({
      amount: 3,
      unit: null,
      quantity: "3",
      name: "eggs",
    });
  });

  it("leaves lines without a quantity alone", () => {
    expect(parseIngredient("Salt to taste")).toMatchObject({
      amount: null,
      quantity: "",
      name: "Salt to taste",
    });
  });
});

describe("scaleIngredient", () => {
  it("scales the quantity only", () => {
    expect(scaleIngredient("2 cups flour", 1.5)).toBe("3 cups flour");
    expect(scaleIngredient("1 cup milk", 0.5)).toBe("½ cup milk");
    expect(scaleIngredient("3 eggs", 2)).toBe("6 eggs");
    expect(scaleIngredient("250 g pasta", 2)).toBe("500 g pasta");
    expect(scaleIngredient("2-3 cloves garlic", 2)).toBe("4–6 cloves garlic");
    expect(scaleIngredient("Salt to taste", 3)).toBe("Salt to taste");
    expect(scaleIngredient("2 cups flour", 1)).toBe("2 cups flour");
  });

  it("formats amounts nicely", () => {
    expect(formatAmount(1.5)).toBe("1 ½");
    expect(formatAmount(0.33)).toBe("⅓");
    expect(formatAmount(0.98)).toBe("1");
    expect(formatAmount(1.25, "kg")).toBe("1.3");
    expect(formatAmount(333, "g")).toBe("335");
  });
});

describe("helpers", () => {
  it("joins edited quantity and ingredient", () => {
    expect(joinIngredient(" 2 cups ", "flour ")).toBe("2 cups flour");
    expect(joinIngredient("", "Salt")).toBe("Salt");
  });

  it("reads servings", () => {
    expect(parseServings("Serves 4-6")).toBe(4);
    expect(parseServings("8 slices")).toBe(8);
    expect(parseServings("a few")).toBeNull();
    expect(parseServings(null)).toBeNull();
  });
});

describe("findTimers", () => {
  it("finds durations in a step", () => {
    expect(findTimers("Bake for 25-30 minutes until golden.")).toEqual([
      { label: "25-30 minutes", seconds: 1500 },
    ]);
    expect(findTimers("Simmer 1 hour 30 minutes, then rest 10 mins.")).toEqual([
      { label: "1 hour 30 minutes", seconds: 5400 },
      { label: "10 mins", seconds: 600 },
    ]);
    expect(findTimers("Whisk the eggs.")).toEqual([]);
    expect(findTimers("Preheat to 200 degrees.")).toEqual([]);
  });

  it("formats a countdown", () => {
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(3725)).toBe("1:02:05");
  });
});

describe("quantities that used to be misread", () => {
  it("reads thousands separators, and still reads a decimal comma", () => {
    expect(parseIngredient("1,500 g flour")).toMatchObject({ amount: 1500, unit: "g" });
    expect(scaleIngredient("1,500 g flour", 2)).toBe("3000 g flour");
    expect(parseIngredient("2,5 dl milk").amount).toBe(2.5);
    expect(parseIngredient("0,125 l cream").amount).toBe(0.125);
  });

  it("leaves an impossible fraction as it's written", () => {
    expect(parseIngredient("1 1/0 cups flour").amount).not.toBe(Infinity);
    expect(scaleIngredient("1 1/0 cups flour", 2)).not.toContain("Infinity");
  });

  it("doesn't round small metric amounts to nothing", () => {
    expect(formatAmount(0.05, "g")).toBe("0.05");
    expect(formatAmount(0.25, "l")).toBe("0.25");
    expect(formatAmount(1.25, "l")).toBe("1.3");
  });
});
