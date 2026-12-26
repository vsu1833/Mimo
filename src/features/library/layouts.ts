import type { EvenWall } from "./wall";

/** How a list of saves can be shown. */
export const LAYOUTS = ["grid", "masonry", "list"] as const;
export type LibraryLayout = (typeof LAYOUTS)[number];

/** One of them, or whatever suits what's in the list, for as long as nobody chose. */
export const LAYOUT_CHOICES = ["auto", ...LAYOUTS] as const;
export type LayoutChoice = (typeof LAYOUT_CHOICES)[number];

/** What the chosen one is kept as in the browser (see `useLocalPreference`). */
export const LAYOUT_KEY = "library-layout";

export function toLayoutChoice(value: string | undefined): LayoutChoice {
  return LAYOUT_CHOICES.find((choice) => choice === value) ?? "auto";
}

/** Covers of one kind stand in even rows; anything else is as tall as what it shows. */
export function layoutFor(choice: LayoutChoice, wall: EvenWall): LibraryLayout {
  if (choice !== "auto") return choice;
  return wall === "covers" ? "grid" : "masonry";
}
