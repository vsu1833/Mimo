/**
 * Ingredient lines ("1 ½ cups flour", "200g butter", "2-3 cloves garlic"):
 * reading the quantity, scaling it for a different number of servings, and
 * splitting a line into quantity and ingredient for editing. Lines without a
 * recognizable quantity ("Salt to taste") are left exactly as they are.
 */

const UNICODE_FRACTIONS: Record<string, number> = {
  "¼": 1 / 4,
  "½": 1 / 2,
  "¾": 3 / 4,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
  "⅕": 1 / 5,
  "⅙": 1 / 6,
};
const FRACTION_CHARS = Object.keys(UNICODE_FRACTIONS).join("");

/** Units that read naturally as fractions (cups, spoons, pieces). */
const FRACTION_UNITS = new Set([
  "cup",
  "cups",
  "tbsp",
  "tablespoon",
  "tablespoons",
  "tsp",
  "teaspoon",
  "teaspoons",
  "pinch",
  "pinches",
  "clove",
  "cloves",
  "can",
  "cans",
  "slice",
  "slices",
  "handful",
  "handfuls",
  "bunch",
  "bunches",
  "stick",
  "sticks",
  "piece",
  "pieces",
  "sprig",
  "sprigs",
  "dash",
  "dashes",
  "package",
  "packages",
  "pkg",
  "lb",
  "lbs",
  "pound",
  "pounds",
  "oz",
  "ounce",
  "ounces",
  "qt",
  "quart",
  "quarts",
  "pint",
  "pints",
]);
/** Metric units, shown as decimals. */
const DECIMAL_UNITS = new Set([
  "g",
  "gram",
  "grams",
  "kg",
  "kilogram",
  "kilograms",
  "ml",
  "milliliter",
  "milliliters",
  "millilitre",
  "millilitres",
  "l",
  "liter",
  "liters",
  "litre",
  "litres",
  "cl",
  "dl",
]);
const UNITS = new Set([...FRACTION_UNITS, ...DECIMAL_UNITS]);

/** "1,500" and "12,000.5": commas between groups of three, not a decimal comma. */
const THOUSANDS = "[1-9]\\d{0,2}(?:,\\d{3})+(?!\\d)(?:\\.\\d+)?";
const NUMBER = `(?:${THOUSANDS}|\\d+(?:[.,]\\d+)?(?:\\s+\\d+\\/\\d+|\\s*[${FRACTION_CHARS}])?|\\d+\\/\\d+|[${FRACTION_CHARS}])`;
const AMOUNT = new RegExp(
  `^\\s*(${NUMBER})(?:\\s*(?:-|–|to)\\s*(${NUMBER}))?(?=[\\s,]|[a-zA-Z]|$)`,
);
const UNIT_WORD = /^\s*([a-zA-Z]+)\.?(?=[\s,]|$)/;

/** "1 1/2" → 1.5, "½" → 0.5, "2,5" → 2.5, "1,500" → 1500. */
export function parseNumber(text: string): number | null {
  const value = text.trim();
  const mixed = value.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    return Number(mixed[3]) ? Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]) : null;
  }
  const fraction = value.match(/^(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[2]) ? Number(fraction[1]) / Number(fraction[2]) : null;
  const unicode = value.match(new RegExp(`^(\\d*)\\s*([${FRACTION_CHARS}])$`));
  if (unicode) return Number(unicode[1] || 0) + UNICODE_FRACTIONS[unicode[2]];
  const grouped = new RegExp(`^${THOUSANDS}$`).test(value);
  const plain = Number(grouped ? value.replaceAll(",", "") : value.replace(",", "."));
  return Number.isFinite(plain) ? plain : null;
}

export interface ParsedIngredient {
  /** Amount (and the top of a range like 2-3), when the line starts with one. */
  amount: number | null;
  amountMax: number | null;
  unit: string | null;
  /** The quantity as written ("1 ½ cups"), or "" when there is none. */
  quantity: string;
  /** Everything after the quantity ("flour, sifted"). */
  name: string;
}

export function parseIngredient(line: string): ParsedIngredient {
  const text = line.trim();
  const none = { amount: null, amountMax: null, unit: null, quantity: "", name: text };
  const match = text.match(AMOUNT);
  const amount = match ? parseNumber(match[1]) : null;
  if (!match || amount === null) return none;
  const amountMax = match[2] ? parseNumber(match[2]) : null;
  let quantityText = match[0];
  let unit: string | null = null;
  const word = text.slice(quantityText.length).match(UNIT_WORD);
  if (word && UNITS.has(word[1].toLowerCase())) {
    unit = word[1];
    quantityText += word[0];
  }
  return {
    amount,
    amountMax,
    unit,
    quantity: quantityText.trim(),
    name: text.slice(quantityText.length).replace(/^[\s,]+/, ""),
  };
}

const NICE_FRACTIONS: [number, string][] = [
  [0, ""],
  [1 / 8, "⅛"],
  [1 / 4, "¼"],
  [1 / 3, "⅓"],
  [1 / 2, "½"],
  [2 / 3, "⅔"],
  [3 / 4, "¾"],
  [1, ""],
];

/** Formats an amount: "1 ½" for cups and pieces, "250" or "1.5" for grams and liters. */
export function formatAmount(value: number, unit: string | null = null): string {
  if (unit && DECIMAL_UNITS.has(unit.toLowerCase())) {
    if (value >= 100) return String(Math.round(value / 5) * 5);
    if (value >= 10) return String(Math.round(value));
    if (value >= 1) return String(Math.round(value * 10) / 10);
    // Small amounts keep two digits that say something: 0.05 g isn't nothing.
    return String(Number(value.toPrecision(2)));
  }
  if (value >= 20) return String(Math.round(value));
  let whole = Math.floor(value);
  const rest = value - whole;
  let best = NICE_FRACTIONS[0];
  for (const candidate of NICE_FRACTIONS) {
    if (Math.abs(candidate[0] - rest) < Math.abs(best[0] - rest)) best = candidate;
  }
  if (best[0] === 1) {
    whole += 1;
    best = NICE_FRACTIONS[0];
  }
  if (!whole && !best[1]) return value > 0 ? "⅛" : "0";
  return [whole || null, best[1] || null].filter(Boolean).join(" ");
}

/** The line with its quantity multiplied by `factor` (unchanged if it has none). */
export function scaleIngredient(line: string, factor: number): string {
  if (factor === 1) return line;
  const parsed = parseIngredient(line);
  if (parsed.amount === null) return line;
  const amount = formatAmount(parsed.amount * factor, parsed.unit);
  const max =
    parsed.amountMax !== null ? `–${formatAmount(parsed.amountMax * factor, parsed.unit)}` : "";
  const unit = parsed.unit ? ` ${parsed.unit}` : "";
  return `${amount}${max}${unit}${parsed.name ? ` ${parsed.name}` : ""}`;
}

/** Joins an edited quantity and ingredient back into one line. */
export function joinIngredient(quantity: string, name: string) {
  return [quantity.trim(), name.trim()].filter(Boolean).join(" ");
}

/** The number of servings in "4", "Serves 4-6" or "8 slices" (first number), if any. */
export function parseServings(text: string | null | undefined): number | null {
  const match = text?.match(/\d+/);
  const value = match ? Number(match[0]) : NaN;
  return Number.isFinite(value) && value > 0 && value <= 500 ? value : null;
}

// -----------------------------------------------------------------------------
// Timers
// -----------------------------------------------------------------------------

export interface StepTimer {
  /** As written in the step ("25-30 minutes"). */
  label: string;
  seconds: number;
}

const DURATION =
  /(\d+(?:[.,]\d+)?|[½¼¾])(?:\s*(?:-|–|to)\s*(\d+(?:[.,]\d+)?))?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi;
const UNIT_SECONDS = (unit: string) => (/^h/i.test(unit) ? 3600 : /^m/i.test(unit) ? 60 : 1);

/**
 * Durations mentioned in a cooking step, for one-tap timers. "1 hour 30
 * minutes" becomes one timer; a range uses its lower end, so you check early.
 */
export function findTimers(step: string): StepTimer[] {
  const timers: StepTimer[] = [];
  let previous: { end: number; timer: StepTimer } | null = null;
  for (const match of step.matchAll(DURATION)) {
    const amount = parseNumber(match[1]);
    if (amount === null || amount <= 0) continue;
    const seconds = Math.round(amount * UNIT_SECONDS(match[3]));
    if (seconds < 10 || seconds > 48 * 3600) continue;
    const start = match.index ?? 0;
    const between = previous ? step.slice(previous.end, start) : "";
    if (
      previous &&
      /^\s*(?:and\s*)?$/i.test(between) &&
      /^h/i.test(previous.timer.label.split(" ").at(-1) ?? "")
    ) {
      previous.timer.seconds += seconds;
      previous.timer.label = `${previous.timer.label} ${match[0]}`;
      previous.end = start + match[0].length;
      continue;
    }
    const timer = { label: match[0], seconds };
    timers.push(timer);
    previous = { end: start + match[0].length, timer };
  }
  return timers;
}

/** "1:05:00", "12:30" */
export function formatClock(totalSeconds: number) {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
