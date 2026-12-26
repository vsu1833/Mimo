/**
 * For the link in a card's title: it covers the whole card, so all of it can be
 * clicked while it's one stop for the keyboard. The card itself is `relative`,
 * and anything else that can be clicked lies above it with `relative z-10`.
 */
export const wholeCard =
  "outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ink";
